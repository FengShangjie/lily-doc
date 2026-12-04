#!/usr/bin/env python3
"""
Package lily-skills into an immutable Aliyun OSS static registry layout:

  <output>/
  ├── index.json
  └── bundles/
      └── <skill-name>/
          └── <version>.tar.gz

Zero third-party dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import base64
import datetime
import fnmatch
import gzip
import hashlib
import hmac
import io
import json
import os
import re
import sys
import tarfile
import urllib.error
import urllib.request
from pathlib import Path

SKILL_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
EXCLUDED_DIRS = {".git", ".github", "docs", "scripts", "prd-bot", "growth-system", "dist-skills", "external"}
SKIP_NAMES = {".DS_Store", ".git", ".github", "__pycache__", ".pytest_cache", "node_modules", "dist-skills"}
SELF_SKIP_RELPATHS = {"scripts/pack_skills_registry.py"}
FORBIDDEN_FILE_PATTERNS = (
    re.compile(r"^\.env(\..+)?$"),
    re.compile(r".*\.pem$", re.IGNORECASE),
    re.compile(r".*\.key$", re.IGNORECASE),
    re.compile(r"^credentials\.json$", re.IGNORECASE),
)


def parse_frontmatter(text: str) -> dict[str, str]:
    result: dict[str, str] = {}
    stripped = text.lstrip("\ufeff \t\r\n")
    if not stripped.startswith("---"):
        return result
    rest = stripped[3:]
    end = rest.find("\n---")
    if end == -1:
        return result
    lines = rest[:end].splitlines()
    i = 0
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()
        for key in ("name", "version", "description"):
            prefix = f"{key}:"
            if line.startswith(prefix):
                val = line[len(prefix) :].strip()
                if val in (">", ">-", "|", "|-"):
                    parts: list[str] = []
                    i += 1
                    while i < len(lines):
                        nxt = lines[i]
                        if nxt.startswith((" ", "\t")):
                            t = nxt.strip()
                            if t:
                                parts.append(t)
                            i += 1
                        elif not nxt.strip():
                            i += 1
                        else:
                            break
                    if parts:
                        result[key] = " ".join(parts)
                    i -= 1
                else:
                    clean = val.strip("\"'")
                    if clean:
                        result[key] = clean
                break
        i += 1
    return result


def load_skillignore(skill_dir: Path) -> list[tuple[str, bool]]:
    """Parse optional `.skillignore` inside a skill directory."""
    ignore_file = skill_dir / ".skillignore"
    if not ignore_file.is_file():
        return []
    rules: list[tuple[str, bool]] = []
    for raw in ignore_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        dir_only = line.endswith("/")
        pat = line.rstrip("/").lstrip("./")
        if pat:
            rules.append((pat, dir_only))
    return rules


def is_ignored(rel_posix: str, is_dir: bool, rules: list[tuple[str, bool]]) -> bool:
    parts = rel_posix.split("/")
    for pat, dir_only in rules:
        if dir_only:
            if is_dir and (rel_posix == pat or fnmatch.fnmatch(rel_posix, pat)):
                return True
            if rel_posix.startswith(pat + "/"):
                return True
            if "/" not in pat and pat in parts[:-1 if not is_dir else None]:
                return True
        else:
            if "/" in pat:
                if fnmatch.fnmatch(rel_posix, pat) or rel_posix.startswith(pat + "/"):
                    return True
            else:
                if fnmatch.fnmatch(parts[-1], pat) or fnmatch.fnmatch(rel_posix, pat):
                    return True
    return False


def iter_skill_files(skill_dir: Path, output_dir: Path | None = None) -> list[Path]:
    rules = load_skillignore(skill_dir)
    resolved_skill = skill_dir.resolve()
    resolved_out = output_dir.resolve() if output_dir else None
    files: list[Path] = []
    for root, dirs, filenames in os.walk(resolved_skill):
        root_path = Path(root)
        kept_dirs: list[str] = []
        for d in sorted(dirs):
            if d in SKIP_NAMES:
                continue
            dp = root_path / d
            if resolved_out and dp.resolve() == resolved_out:
                continue
            rel_dir = dp.relative_to(resolved_skill).as_posix()
            if is_ignored(rel_dir, is_dir=True, rules=rules):
                continue
            if dp.is_symlink():
                raise ValueError(f"禁止在 skill 目录中包含符号链接: {rel_dir}")
            kept_dirs.append(d)
        dirs[:] = kept_dirs
        for fn in sorted(filenames):
            if fn in SKIP_NAMES:
                continue
            fp = root_path / fn
            rel_file = fp.relative_to(resolved_skill).as_posix()
            if rel_file in SELF_SKIP_RELPATHS:
                continue
            if is_ignored(rel_file, is_dir=False, rules=rules):
                continue
            if fp.is_symlink():
                raise ValueError(f"禁止在 skill 目录中包含符号链接: {rel_file}")
            for pat in FORBIDDEN_FILE_PATTERNS:
                if pat.match(fn):
                    raise ValueError(f"检测到疑似敏感文件，已拦截打包: {rel_file}")
            files.append(fp)
    return files


def build_deterministic_tar_gz(skill_dir: Path, skill_name: str, files: list[Path]) -> bytes:
    resolved_skill = skill_dir.resolve()
    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tar:
            for fp in files:
                rel = fp.relative_to(resolved_skill).as_posix()
                arcname = f"{skill_name}/{rel}"
                data = fp.read_bytes()
                info = tarfile.TarInfo(name=arcname)
                info.size = len(data)
                info.mtime = 0
                info.uid = 0
                info.gid = 0
                info.uname = ""
                info.gname = ""
                mode = fp.stat().st_mode
                info.mode = 0o755 if (mode & 0o111) else 0o644
                tar.addfile(info, io.BytesIO(data))
    return buf.getvalue()


DEFAULT_OWNER_REPO = "lily-bearing/lily-skills"


def discover_skill_dirs(source_dir: Path) -> list[Path]:
    """Support either a repo/folder containing multiple <skill>/SKILL.md dirs,
    or a single skill directory that directly contains SKILL.md."""
    if (source_dir / "SKILL.md").is_file():
        return [source_dir]
    dirs: list[Path] = []
    for child in sorted(source_dir.iterdir(), key=lambda p: p.name):
        if not child.is_dir() or child.name.startswith(".") or child.name in EXCLUDED_DIRS:
            continue
        if (child / "SKILL.md").is_file():
            dirs.append(child)
    return dirs


def pack_repository(
    source_dir: Path,
    output_dir: Path,
    check_only: bool,
    source_repo: str = "",
    skill_name_override: str = "",
) -> dict:
    if not source_dir.is_dir():
        raise ValueError(f"源目录不存在: {source_dir}")

    discovered = discover_skill_dirs(source_dir)
    if skill_name_override and len(discovered) > 1:
        raise ValueError("--skill-name 仅适用于单技能目录")

    entries = []
    errors: list[str] = []

    for child in discovered:
        skill_md = child / "SKILL.md"
        name = skill_name_override.strip() or child.resolve().name
        if not SKILL_NAME_RE.match(name):
            errors.append(f"技能目录名不合法: {name}")
            continue

        try:
            fm = parse_frontmatter(skill_md.read_text(encoding="utf-8"))
            if not fm.get("description"):
                errors.append(f"{name}/SKILL.md 缺少 frontmatter description 字段")
                continue

            files = iter_skill_files(child, output_dir=output_dir)
            archive = build_deterministic_tar_gz(child, name, files)
            digest = hashlib.sha256(archive).hexdigest()

            base_ver = fm.get("version", "").strip()
            # Ensure immutable bundle filename even when version frontmatter is omitted
            if base_ver and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,31}", base_ver):
                version = f"{base_ver}-{digest[:8]}"
            else:
                version = f"1.0.0-{digest[:8]}"

            rel_bundle = f"bundles/{name}/{version}.tar.gz"
            if not check_only:
                bundle_path = output_dir / rel_bundle
                bundle_path.parent.mkdir(parents=True, exist_ok=True)
                bundle_path.write_bytes(archive)

            entry = {
                "name": name,
                "version": version,
                "description": fm["description"],
                "sha256": digest,
                "download_url": rel_bundle,
                "clients": ["codex", "antigravity"],
            }
            if source_repo:
                entry["source_repo"] = source_repo
            entries.append(entry)
        except Exception as exc:
            errors.append(f"{name}: {exc}")

    if errors:
        for err in errors:
            print(f"[ERROR] {err}", file=sys.stderr)
        raise SystemExit(1)

    if not entries:
        print("[ERROR] 未在目录中发现任何有效 skill（需包含 SKILL.md）", file=sys.stderr)
        raise SystemExit(1)

    index = {
        "schema_version": 1,
        "updated_at": datetime.datetime.now(datetime.timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z"),
        "skills": entries,
    }

    if not check_only:
        output_dir.mkdir(parents=True, exist_ok=True)
        index_path = output_dir / "index.json"
        index_path.write_text(
            json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )

    return index


def merge_remote_index(remote_index: dict, local_index: dict, owner_repo: str) -> dict:
    """Safely merge local skills from `owner_repo` into remote `index.json`.

    - Preserves all remote skills belonging to other repositories.
    - Replaces only skills belonging to `owner_repo` (legacy entries without
      `source_repo` are treated as owned by DEFAULT_OWNER_REPO).
    - Rejects cross-repository skill name collisions to prevent hijacking.
    """
    if not owner_repo:
        raise ValueError("启用 --merge-remote 时必须指定 --source-repo（或设置 GITHUB_REPOSITORY）")

    local_skills = local_index.get("skills", [])
    local_names = {s["name"] for s in local_skills}

    kept_remote: list[dict] = []
    for remote_skill in remote_index.get("skills", []):
        r_name = remote_skill["name"]
        r_owner = (remote_skill.get("source_repo") or DEFAULT_OWNER_REPO).strip()
        if r_owner == owner_repo:
            # Owned by current repo: will be replaced by fresh local_skills
            continue
        if r_name in local_names:
            raise ValueError(
                f"技能名冲突: '{r_name}' 已归属仓库 '{r_owner}'，禁止由 '{owner_repo}' 覆盖"
            )
        kept_remote.append(remote_skill)

    merged_local = []
    for s in local_skills:
        item = dict(s)
        item["source_repo"] = owner_repo
        merged_local.append(item)

    merged = sorted(kept_remote + merged_local, key=lambda x: x["name"])
    return {
        "schema_version": 1,
        "updated_at": datetime.datetime.now(datetime.timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z"),
        "skills": merged,
    }


def _oss_sign(method: str, content_type: str, date_str: str, bucket: str, key: str, sk: str) -> str:
    sts = f"{method}\n\n{content_type}\n{date_str}\n/{bucket}/{key}"
    digest = hmac.new(sk.encode("utf-8"), sts.encode("utf-8"), hashlib.sha1).digest()
    return base64.b64encode(digest).decode("ascii")


def _oss_request(
    method: str,
    endpoint: str,
    bucket: str,
    key: str,
    ak: str,
    sk: str,
    body: bytes | None = None,
    content_type: str = "",
    extra_headers: dict[str, str] | None = None,
) -> tuple[int, bytes]:
    host = endpoint.replace("https://", "").replace("http://", "").strip("/")
    url = f"https://{bucket}.{host}/{key}"
    date_str = datetime.datetime.now(datetime.timezone.utc).strftime("%a, %d %b %Y %H:%M:%S GMT")
    sig = _oss_sign(method, content_type, date_str, bucket, key, sk)
    headers = {
        "Date": date_str,
        "Authorization": f"OSS {ak}:{sig}",
    }
    if content_type:
        headers["Content-Type"] = content_type
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def upload_dist_to_oss(
    dist_dir: Path,
    merge_remote: bool = False,
    source_repo: str = "",
) -> None:
    endpoint = os.environ.get("OSS_ENDPOINT", "").strip()
    bucket = os.environ.get("OSS_BUCKET", "").strip()
    prefix = os.environ.get("OSS_PREFIX", "skills").strip().strip("/")
    ak = os.environ.get("OSS_ACCESS_KEY_ID", "").strip()
    sk = os.environ.get("OSS_ACCESS_KEY_SECRET", "").strip()
    if not all([endpoint, bucket, ak, sk]):
        raise ValueError("缺少 OSS_ENDPOINT / OSS_BUCKET / OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET")

    index_path = dist_dir / "index.json"
    if not index_path.is_file():
        raise ValueError(f"缺少索引文件: {index_path}")
    index = json.loads(index_path.read_text(encoding="utf-8"))

    def obj_key(rel: str) -> str:
        rel_clean = rel.lstrip("/")
        return f"{prefix}/{rel_clean}" if prefix else rel_clean

    idx_key = obj_key("index.json")
    final_index = index
    remote_skills_before: list[dict] | None = None
    if merge_remote:
        owner_repo = source_repo.strip() or os.environ.get("GITHUB_REPOSITORY", "").strip()
        get_status, remote_body = _oss_request("GET", endpoint, bucket, idx_key, ak, sk)
        if get_status == 200:
            remote_index = json.loads(remote_body.decode("utf-8"))
            remote_skills_before = remote_index.get("skills", [])
        elif get_status == 404:
            remote_index = {"schema_version": 1, "skills": []}
        else:
            raise RuntimeError(
                f"读取远端 {idx_key} 失败 (HTTP {get_status}): {remote_body.decode('utf-8', 'ignore')[:300]}"
            )
        final_index = merge_remote_index(remote_index, index, owner_repo)
        print(
            f"[MERGE] 已与远端索引合并 (source_repo={owner_repo}): "
            f"本次 {len(index.get('skills', []))} 个，合并后总计 {len(final_index['skills'])} 个"
        )

    # 1. 先上传所有不可变版本包（已存在同版本包直接跳过）
    uploaded = 0
    skipped = 0
    for skill in index.get("skills", []):
        rel_url = skill["download_url"]
        bundle_file = dist_dir / rel_url
        if not bundle_file.is_file():
            raise ValueError(f"缺少打包产物: {bundle_file}")
        key = obj_key(rel_url)
        head_status, _ = _oss_request("HEAD", endpoint, bucket, key, ak, sk)
        if head_status == 200:
            skipped += 1
            print(f"  [SKIP] {key} (已存在)")
            continue
        data = bundle_file.read_bytes()
        put_status, err_body = _oss_request(
            "PUT",
            endpoint,
            bucket,
            key,
            ak,
            sk,
            body=data,
            content_type="application/gzip",
        )
        if put_status not in (200, 201):
            raise RuntimeError(f"上传 {key} 失败 (HTTP {put_status}): {err_body.decode('utf-8', 'ignore')[:300]}")
        uploaded += 1
        print(f"  [PUT]  {key} ({len(data)} bytes)")

    # 2. 全部版本包就位后再原子覆盖 index.json（合并内容完全无变化时跳过重写）
    if merge_remote and uploaded == 0 and remote_skills_before is not None and remote_skills_before == final_index["skills"]:
        print(f"[OK] OSS 无需更新: 所有包已存在且 {idx_key} 内容无变化")
        return

    idx_bytes = (json.dumps(final_index, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    put_status, err_body = _oss_request(
        "PUT",
        endpoint,
        bucket,
        idx_key,
        ak,
        sk,
        body=idx_bytes,
        content_type="application/json; charset=utf-8",
        extra_headers={"Cache-Control": "no-cache"},
    )
    if put_status not in (200, 201):
        raise RuntimeError(f"上传 {idx_key} 失败 (HTTP {put_status}): {err_body.decode('utf-8', 'ignore')[:300]}")
    print(f"[OK] OSS 发布完成: 上传 {uploaded} 个新包，跳过 {skipped} 个已有包，已更新 {idx_key}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate, pack, and publish lily-skills to Aliyun OSS")
    parser.add_argument("--source", type=Path, default=Path("."), help="Skills root dir or a single skill dir containing SKILL.md")
    parser.add_argument("--output", type=Path, default=Path("dist-skills"), help="Output directory")
    parser.add_argument("--skill-name", default="", help="Override skill name for a single skill directory")
    parser.add_argument("--check", action="store_true", help="Validate only without writing files")
    parser.add_argument("--upload-only", type=Path, help="Upload an already-packed dist directory to Aliyun OSS")
    parser.add_argument("--merge-remote", action="store_true", help="Merge into remote OSS skills/index.json instead of overwriting other repos' skills")
    parser.add_argument("--source-repo", default="", help="Repository owner/name (defaults to $GITHUB_REPOSITORY)")
    args = parser.parse_args()

    source_repo = args.source_repo.strip() or os.environ.get("GITHUB_REPOSITORY", "").strip()

    if args.upload_only:
        upload_dist_to_oss(args.upload_only, merge_remote=args.merge_remote, source_repo=source_repo)
        return 0

    index = pack_repository(
        args.source,
        args.output,
        args.check,
        source_repo=source_repo,
        skill_name_override=args.skill_name,
    )
    mode = "校验通过" if args.check else f"已打包至 {args.output}"
    print(f"[OK] 共 {len(index['skills'])} 个 skills {mode}:")
    for s in index["skills"]:
        print(f"  - {s['name']:<28} {s['version']}  sha256={s['sha256'][:12]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
