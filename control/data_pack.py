"""Export reviewed DEV fixtures, never database snapshots, secrets or personal drafts."""
import hashlib
import json
from zipfile import ZipFile, ZIP_DEFLATED

from .decision_rules import catalog as operations
from .catalog import compile_catalog, dictionary_csv
from .operating import TEAMS
from .pillars import FIXTURE, records
from .priorities import build
from .scenarios import catalog
from .widgets import GROUPS, offline_snapshot


def bundles(folder, html, datasets):
    definitions = compile_catalog()
    paths = []
    for domain, pillar in TEAMS.items():
        topics = [v for v in definitions if v["pillar"] == pillar]
        samples = []
        for i in range(len(FIXTURE["sites"]) if domain == "scm" else 1):
            rows = records(domain,i)
            queue = build(domain,i,rows,FIXTURE,{"grids":{}})
            for item in queue["items"]:
                if item["recordId"] not in {r["id"] for r in rows}:
                    raise ValueError("Unlinked priority")
            samples.append(dict(site=i, records=rows, metrics=datasets[f"{domain}.{i}"],
                                widgets=offline_snapshot(domain,i)["panels"], priorities=queue["items"]))
        data = dict(version=1, pillar=pillar, source="DEV fixtures", workflow=queue["rule"],
                    widgetGroups=[g for g in GROUPS if g["domain"]==domain], decisions=operations(domain),scenarios=catalog(domain), snapshots=samples)
        if data["workflow"]["topicId"] not in {t["topic_id"] for t in topics}:
            raise ValueError("Unknown business workflow")
        info = f"""# Fusion Data · {pillar}

Mở {pillar}.html bằng trình duyệt. Dùng nút Trung tâm điều hành trên thanh công cụ để xem {len(data["widgetGroups"])*4} widget.
- widgetGroups trong data.json mô tả từng widget. snapshots[].widgets chứa dữ liệu theo kho.
- Nhấn tiêu đề để mở chi tiết, tải báo cáo hoặc soạn bản nháp liên lạc.
Chọn Hành động → Trung tâm hành động để thử quy trình và xuất kết quả JSON.
Mở Vì sao cần xử lý để xem quy tắc của từng nhắc việc.
Có thể lọc ưu tiên và soạn thư nháp ngoại tuyến. Bản web dùng chung giao diện và dữ liệu minh họa của bốn phân hệ.
CSV và JSON chỉ chứa dữ liệu DEV của {pillar}. Không có dữ liệu phiên làm việc hoặc khóa xác thực.

- catalog.csv có {len(topics)} nghiệp vụ với mã, tác tử, chỉ số, bước kiểm tra và nguồn.
- data.json có quy tắc của phân hệ, bản ghi, chỉ số và danh sách ưu tiên theo từng điểm.
- Mỗi recordId trong priorities thuộc records của cùng site. Chuỗi song ngữ dùng thứ tự Anh rồi Việt.
- Chỉ số có sample=true là số liệu minh họa. Không cộng lại chỉ số theo số chủ đề.

Để dùng Ask Oracle, ghi thay đổi và phê duyệt trên DEV, chạy gói Fusion-DEV.zip rồi mở /{domain}/.
Không tự động gửi email, cập nhật hệ thống Oracle hoặc đưa ra quyết định nhân sự.
"""
        page=html.replace('if(!location.hash)location.hash="systems"',f'if(!location.hash)location.hash="{domain}"',1)
        if page==html:
            raise ValueError("Missing offline entrypoint")
        files={pillar+".html":page.encode(), "catalog.csv":dictionary_csv(topics),
               "data.json":json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False).encode(),
               "README.md":info.encode()}
        out=folder / ("Fusion-Data-"+pillar+".zip")
        with ZipFile(out,"w", ZIP_DEFLATED) as archive:
            for filename, content in files.items():
                archive.writestr(filename,content)
            archive.writestr("SHA256SUMS.txt","".join(
                f"{hashlib.sha256(content).hexdigest()}  {name}\n" for name,content in files.items()))
        with ZipFile(out) as archive:
            if archive.testzip():
                raise ValueError("Invalid data bundle")
        paths.append(out)
    return paths
