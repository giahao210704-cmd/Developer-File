"""Create the same offline and editable frontend deliverables in both CI systems."""

import argparse
import hashlib
import json
import os
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend-release"
OFFLINE = OUT / "Fusion-Agent-Studio-Motion.html"
SYSTEMS = OUT / "Fusion-Business-Systems.html"
ARCHIVE = OFFLINE.with_suffix(".zip")
RUNTIME = OUT / "Fusion-DEV.zip"
CONFIG = [
    "package-lock.json",
    "tsconfig.json",
    "tsconfig.legacy.json",
    "postcss.config.mjs",
    "eslint.config.mjs",
    "vite.config.ts",
    "next.config.mjs",
    "tools/combine.mjs",
    "tools/fusion-offline.mjs",
    "data/CallAPI.json",
    "data/approved-tools.json",
    "data/workflow.json",
    "data/widgets.json", "data/areas.json", "data/specialists.json", "data/pillars.json",
    "control/personas.json", "control/widget_samples.json",
    "index.html",
    "builder/index.html",
    "allocation/index.html",
]
SOURCE = {"app", "fusion", "web", "public", "src"}
STATIC = {".webmanifest", ".png", ".js", ".html", ".css", ".svg", ".txt", ".woff2", ".json", ".ico", ".woff"}
README = """Fusion AI Agent Studio · Frontend

Mở Fusion-Agent-Studio-Motion.html bằng Chrome để xem giao diện ngoại tuyến.
Chọn Fusion Business Systems để vào ERP, SCM, HCM và CX. Khi triển khai qua HTTPS,
mở /systems/ và chọn cài đặt ứng dụng web để dùng biểu tượng Fusion trên máy.
Tệp HTML dùng biểu tượng tab. Biểu tượng tệp do hệ điều hành quản lý.
Để chỉnh sửa, mở source/ bằng VS Code và chạy các lệnh sau với Node.js 22.

npm ci
npm run lint
npm run build
npm run build:offline -- Studio.html

Thư mục dist/ chứa bản web. Khi triển khai, phục vụ dist/ tại đường dẫn gốc
và định tuyến /api/ tới backend của dự án. Bản ngoại tuyến dùng dữ liệu cục bộ.
Kết nối đến dịch vụ AI, xác thực và đồng bộ ADB cần backend và cấu hình riêng.
"""


def write_file(archive, path, name):
    if path.is_symlink() or path.resolve() != path.absolute():
        raise ValueError(f"Refusing symlink at {name}")
    archive.write(path, name)


def package_runtime():
    """Ship the same UI with just the files required by the two DEV images."""
    # The installer verifies the pinned compiler before copying the bundle.
    subprocess.run(["bash", "fusion-agent-mvp/cli/install-oracle.sh"], check=True)
    gateway = "fusion-agent-mvp/gateway"
    paths = [
        "contracts/workspace-v1.openapi.json", "contracts/workspace-refresh.v1.json", "docs/Workspace-Sync.md",
        ".dockerignore", "deploy/Containerfile", "requirements.txt", "server.py",
        "studio_api.py", "generation_api.py", "source_api.py", "assistant_api.py",
        "data/CallAPI.json", "data/approved-tools.json", "data/workflow.json", "data/widgets.json", "data/areas.json", "data/specialists.json", "data/pillars.json",
        "allocation/*.py", "allocation/demo.json", "allocation/definition.json",
        "control/*.py", "control/*.sql", "control/assets/*.ttf", "control/assets/*.txt", "control/personas.json", "control/widget_samples.json",
        "fusion-agent-mvp/compose.runtime.yaml", "fusion-agent-mvp/compose.robotics.yaml",
        "fusion-agent-mvp/RUNTIME.md",
        f"{gateway}/.dockerignore", f"{gateway}/Dockerfile",
        f"{gateway}/*.mjs", f"{gateway}/Thiết kế.json",
    ]
    tracked = subprocess.check_output(
        ["git", "ls-files", "--error-unmatch", "-z", "--", *paths]
    ).decode().split("\0")
    vendor = ("aistudio.mjs", "REVISION", "LICENSE.txt", "THIRD_PARTY_LICENSES.txt")
    with zipfile.ZipFile(RUNTIME, "w", zipfile.ZIP_DEFLATED) as bundle:
        for name in filter(None, tracked):
            write_file(bundle, Path(name), name)
        for filename in vendor:
            path = Path(gateway, "vendor", filename)
            write_file(bundle, path, path.as_posix())
        with zipfile.ZipFile(ARCHIVE) as frontend:
            for name in frontend.namelist():
                if name.startswith(("dist/", "licenses/")):
                    bundle.writestr(name, frontend.read(name))
        bundle.writestr("README.txt", """Fusion AI Agent Studio · DEV

Giải nén rồi chạy từ thư mục chứa tệp này với Docker Compose v2.
docker compose -f fusion-agent-mvp/compose.runtime.yaml up -d --build --wait

Trên máy chạy Docker, mở http://127.0.0.1:3012/systems/ để chọn ERP, SCM,
HCM hoặc CX. Trình thiết kế ở http://127.0.0.1:3012/applications/.
Trong Chrome, chọn mục cài đặt ứng dụng web trên thanh địa chỉ hoặc trong menu.
Khi cài xong, biểu tượng Fusion Agent mở trang chọn bốn workspace.

Chọn SCM, chọn kho, chọn mã hàng, nhấn Review requisition để thử duyệt.
Dữ liệu và mã giao dịch DEV chỉ có hiệu lực trong bản thử nghiệm này.
Mỗi trình duyệt giữ phiên riêng. Trạng thái phiếu được lưu ở backend.
Bản DEV không gửi thư, tạo đơn thật hay ghi vào Fusion.
Lần đầu cần Internet để tải image và thư viện. DEV dùng dữ liệu tổng hợp
và quy tắc cục bộ. Xem fusion-agent-mvp/RUNTIME.md để biết thêm chi tiết.

Dừng và giữ dữ liệu
docker compose -f fusion-agent-mvp/compose.runtime.yaml stop
""")
    with zipfile.ZipFile(RUNTIME) as bundle:
        if bundle.testzip() is not None:
            raise ValueError("Corrupt DEV archive")


def package(with_runtime=False):
    os.chdir(ROOT)
    if not all(
        Path(file).is_file() for file in ("dist/index.html", "dist/generate/index.html")
    ):
        raise SystemExit("Run npm run build first.")
    OUT.mkdir(exist_ok=True)
    subprocess.run(["node", "tools/fusion-offline.mjs", str(OFFLINE), str(SYSTEMS)], check=True)
    # Embed read-only projections computed from the checked-in synthetic catalogue only.
    import sys
    sys.path.insert(0, str(ROOT))
    from control.catalog import compile_catalog
    compile_catalog()
    from control.pillars import FIXTURE, records
    from control.area_engine import CATALOG, projections
    datasets = {f"{d}.{i}":projections(d,records(d,i),FIXTURE,{"grids":{}},0,True)
                for d in CATALOG for i in range(len(FIXTURE["sites"]) if d=="scm" else 1)}
    from control.decision_rules import catalog as playbooks
    from control.priorities import build
    priority = {f"{d}.{i}":build(d,i,records(d,i),FIXTURE,{"grids":{}})
                for d in CATALOG for i in range(len(FIXTURE["sites"]) if d=="scm" else 1)}
    from control.widgets import offline_snapshot
    widgets = json.dumps({k:offline_snapshot(k.split('.')[0],int(k.split('.')[1])) for k in datasets},
                         ensure_ascii=False).replace("<",r"\u003c")
    queue = json.dumps(priority,ensure_ascii=False).replace("<",r"\u003c")
    samples = json.dumps(datasets,ensure_ascii=False).replace("<",r"\u003c")
    rules=json.dumps({d:playbooks(d) for d in CATALOG},ensure_ascii=False)
    for path in (OFFLINE, SYSTEMS):
        html = path.read_text(encoding="utf8")
        tag = '<script type="application/json" id="area-samples">'+samples+'</script>'
        tag += '<script type="application/json" id="priority-samples">'+queue+'</script>'
        tag += '<script type="application/json" id="decision-samples">'+rules+'</script>'
        tag += '<script type="application/json" id="widget-samples">'+widgets+'</script>'
        path.write_text(html.replace("<body>","<body>"+tag,1),encoding="utf8")
    manifest = json.loads(Path("package.json").read_text())
    manifest["scripts"] = {
        key: manifest["scripts"][key]
        for key in ("dev", "dev:classic", "build", "typecheck", "lint", "build:offline")
    }
    # Only tracked frontend files are candidates. Do not archive the working tree,
    # local environment, wallet, notebook exports, cache or gateway.
    tracked = subprocess.check_output(["git", "ls-files", "-z", "--", *sorted(SOURCE)])
    with zipfile.ZipFile(ARCHIVE, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("README.txt", README)
        write_file(archive, OFFLINE, OFFLINE.name)
        archive.writestr("source/package.json", json.dumps(manifest, indent=2) + "\n")
        for filename in CONFIG:
            write_file(archive, Path(filename), "source/" + filename)
        for filename in tracked.decode().split("\0"):
            path = Path(filename)
            if path.suffix in STATIC | {".ts", ".tsx"}:
                write_file(archive, path, "source/" + filename)
        for path in sorted(Path("dist").rglob("*")):
            if path.is_file() and path.suffix in STATIC:
                write_file(archive, path, path.as_posix())
        for font in ("inter", "source-serif-4"):
            license_path = Path("node_modules/@fontsource-variable") / font / "LICENSE"
            write_file(archive, license_path, f"licenses/{font}.txt")
    with zipfile.ZipFile(ARCHIVE) as archive:
        if archive.testzip() is not None:
            raise ValueError("Corrupt frontend archive")
    from control.data_pack import bundles
    releases = [OFFLINE, SYSTEMS, ARCHIVE, *bundles(OUT, SYSTEMS.read_text(encoding="utf8"), datasets)]
    if with_runtime:
        package_runtime()
        releases.append(RUNTIME)
    checksums = "".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n"
        for path in releases
    )
    (OUT / "SHA256SUMS.txt").write_text(checksums)
    print(checksums, end="")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-runtime", action="store_true")
    package(parser.parse_args().with_runtime)
