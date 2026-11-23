"""Create a source-only ZIP of Glova Option A for handoff and deployment."""

from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "Glova-Option-A"
OUTPUT = ROOT / f"{PROJECT}.zip"
ROOT_FILES = (
    ".gitignore",
    "README.md",
    "drizzle.config.ts",
    "next.config.ts",
    "eslint.config.mjs",
    "postcss.config.mjs",
    "tsconfig.json",
    "package.json",
    "package-lock.json",
    "render.yaml",
    "scripts/package-website.py",
)
FILE_TYPES = {
    "src": {".ts", ".tsx", ".css", ".txt", ".woff2", ".svg", ".png", ".ico"},
    "drizzle": {".sql", ".json"},
    "public": {".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg", ".ico", ".woff2", ".txt"},
}


def project_files():
    for path in ROOT_FILES:
        yield ROOT / path
    for directory, allowed_types in FILE_TYPES.items():
        base = ROOT / directory
        if not base.is_dir() or base.is_symlink():
            raise ValueError(f"Missing or invalid project directory: {directory}")
        for file in sorted(base.rglob("*")):
            rel = file.relative_to(base)
            if any(part.startswith(".") or part in {"uploads", "node_modules"} for part in rel.parts):
                continue
            if file.is_file() and file.suffix.lower() in allowed_types:
                yield file


def main():
    files = sorted(project_files())
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(prefix="glova-", suffix=".zip", dir=OUTPUT.parent, delete=False) as staging:
        temporary_zip = Path(staging.name)
    try:
        with ZipFile(temporary_zip, "w", compression=ZIP_DEFLATED) as archive:
            for file in files:
                relative = file.relative_to(ROOT)
                if not file.is_file() or file.resolve() != file:
                    raise ValueError(f"Missing regular project file: {relative}")
                archive.write(file, str(Path(PROJECT) / relative))
        temporary_zip.replace(OUTPUT)
    finally:
        temporary_zip.unlink(missing_ok=True)
    print(f"Created {OUTPUT.relative_to(ROOT)} with {len(files)} project files.")


if __name__ == "__main__":
    main()
