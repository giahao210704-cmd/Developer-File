"""Decision support over a single authorized workspace. No network calls or writes."""
import re

from .experts import normalize

# A decision brief uses paired specialist perspectives on the same scoped records.
RULES = {
    "erp": {
        "topicId":"erp.period-close",
        "agents":["Ledger Agent","Account Reconciliation Agent"],
        "domain":["Period close · current ledger only","Khóa sổ trong kỳ và sổ cái đang chọn"],
        "context":["Period, open batches and pending entries","Kỳ, lô chưa xử lý và số bút toán chờ"],
        "reason":["Review batches of 1,000 or more first, then sort by pending count.",
                  "Ưu tiên lô từ 1.000 giao dịch, sau đó xếp theo số giao dịch chờ giảm dần."],
        "action":["Check the journal or request reconciliation before submitting a posting for review.",
                  "Đối chiếu nhật ký hoặc yêu cầu xác minh trước khi trình duyệt hạch toán."],
    },
    "scm": {
        "topicId":"scm.stock-replenishment",
        "agents":["Inventory Optimization Agent","Supplier Performance Agent"],
        "domain":["Replenishment · selected warehouse only","Bổ sung hàng tại kho đang chọn"],
        "context":["Stock, target, days without movement and supplier","Tồn, định mức, ngày không dịch chuyển và nhà cung cấp"],
        "reason":["Empty first, then shortages with at least three idle days. Break ties by shortage.",
                  "Ưu tiên hết hàng, tiếp đến thiếu hàng đứng yên từ ba ngày. Cùng mức thì xét lượng thiếu."],
        "action":["Confirm delivery or submit a requisition for approval. A request is not a receipt.",
                  "Xác nhận lịch giao hoặc trình duyệt yêu cầu mua. Hàng về cần được nhập kho riêng."],
    },
    "talent": {
        "topicId":"talent.talent",
        "agents":["Talent Review Assistant","Workforce Scheduling Agent"],
        "domain":["Review readiness · human assessment only","Chuẩn bị đánh giá nhân sự do con người phụ trách"],
        "context":["Department, shift and missing review inputs","Phòng ban, ca làm và thông tin đánh giá còn thiếu"],
        "reason":["Check missing assessments first. This queue never ranks employees by ability.",
                  "Kiểm tra hồ sơ chưa đánh giá trước. Thứ tự xử lý không phản ánh năng lực."],
        "action":["Request evidence or submit the review for human validation. No hiring or pay decision.",
                  "Xin thêm minh chứng hoặc trình người phụ trách xem xét. Không quyết định tuyển dụng hay lương."],
    },
    "cx": {
        "topicId":"cx.opportunities",
        "agents":["Opportunity Agent","Revenue Forecasting Agent"],
        "domain":["Sales pipeline · accessible opportunities only","Phễu bán hàng trong phạm vi được cấp quyền"],
        "context":["Owner, sales stage, amount and win probability","Phụ trách, giai đoạn, giá trị và xác suất thắng"],
        "reason":["Flag probabilities below 30%, then below 50%. Within each group, sort by unweighted less weighted value.",
                  "Ưu tiên xác suất dưới 30%, tiếp đến dưới 50%. Cùng mức thì xét chênh lệch giữa giá trị gốc và giá trị có trọng số."],
        "action":["Confirm the next milestone or request an owner follow-up. Pricing changes require separate review.",
                  "Xác nhận mốc tiếp theo hoặc trình duyệt việc theo dõi. Thay đổi giá cần phiếu duyệt riêng."],
    },
}
ORDER = ("now","next","watch")
VI={"Morning":"Sáng","Afternoon":"Chiều","Night":"Đêm","Off":"Nghỉ",
    "Operations":"Vận hành","Sales":"Kinh doanh","Finance":"Tài chính","Engineering":"Kỹ thuật"}


def build(domain, site, rows, fixture, talent):
    """Never use an unfiltered fixture for joins. IDs come from delegated rows."""
    rule = RULES[domain]
    active = [r for r in rows if not r.get("transactionId")]
    items = []
    for row in active:
        key = row["id"]
        if domain == "erp":
            n, period = row["count"], fixture["periods"][0]
            if not n:
                continue
            level, impact = (0 if n>=1000 else 1), n
            facts = [f"{period} · {n:,} pending",f"{period} · {n:,} giao dịch chờ".replace(",",".")]
            others = sum(r["count"] for r in active if r["id"]!=key)
            link = [f"{others:,} other entries are open. Reconcile the control total before close.",
                    f"Còn {others:,} giao dịch khác. Đối chiếu tổng kiểm soát trước khi khóa sổ.".replace(",",".")]
            recipient=["General Ledger team","Nhóm kế toán sổ cái"]
            message=[f"Please reconcile {key} for {period} and confirm the {n:,} pending entries before close.",
                     f"Vui lòng đối chiếu lô {key} kỳ {period} và xác nhận {n:,} giao dịch đang chờ trước khi khóa sổ.".replace(",",".")]
        elif domain=="scm":
            n, days, supplier = row["quantity"],row["days"],row["supplier"]
            if not n:
                continue
            level, impact = (0 if row["stock"]==0 else 1 if days>=3 else 2), n
            location = fixture["sites"][site]["name"]
            facts=[f"{location} · {n} short · {days} days idle", f"{location} · Thiếu {n} · {days} ngày không dịch chuyển"]
            linked=[r for r in active if r["supplier"]==supplier and r["quantity"]]
            units=sum(r["quantity"] for r in linked)
            link=[f"{supplier} · {len(linked)} SKU(s) short by {units} units before buffer. Check inbound deliveries.",
                  f"{supplier} · {len(linked)} mã thiếu tổng cộng {units} sản phẩm trước dự phòng. Kiểm tra hàng đang về."]
            recipient=[supplier,supplier]
            message=[f"Please confirm the next delivery date and available quantity for {key} at {location}.",
                     f"Vui lòng xác nhận ngày giao gần nhất và số lượng có thể giao cho mã {key} tại {location}."]
        elif domain=="talent":
            grid=talent.get("grids",{}).get("2",fixture["talentGroups"])
            missing=grid[int(key)]==9
            level, impact=(1 if missing else 2),0
            team, shift=row["department"],row["shift"]
            cohort=[r for r in active if r["department"]==team and r["shift"]==shift]
            total=sum(grid[int(r["id"])]==9 for r in cohort)
            facts=[team+" · "+("Assessment missing" if missing else "Validate review"),
                   VI[team]+" · "+("Thiếu đánh giá" if missing else "Xác minh hồ sơ")]
            link=[f"{shift} · {total} of {len(cohort)} reviews in this team and shift lack input. Coordinate time with the manager.",
                  f"Ca làm · {VI[shift]}. Có {total}/{len(cohort)} hồ sơ cùng phòng và ca thiếu đánh giá. Thống nhất lịch với quản lý."]
            recipient=["Responsible HR partner","Chuyên viên nhân sự phụ trách"]
            message=["Please arrange a private review and verify the evidence in the restricted HR workspace.",
                     "Vui lòng sắp xếp buổi đánh giá riêng và kiểm tra minh chứng trong hệ thống nhân sự có phân quyền."]
        else:
            probability, amount=row["probability"],row["amount"]
            owner, stage=fixture["pipeline"][int(key)][1:5:3]
            level=0 if probability<30 else 1 if probability<50 else 2
            weighted=amount*probability/100
            impact=round(amount-weighted,2)
            facts=[f"{amount:.2f} M USD · {probability:g}% win probability",f"{amount:.2f} triệu USD · Xác suất {probability:g}%".replace(".",",")]
            link=[f"{stage} · {owner}. Weighted value is {weighted:.2f} M USD, a gap of {impact:.2f} M USD.",
                  f"{stage} · {owner}. Giá trị có trọng số {weighted:.2f} triệu USD, chênh {impact:.2f} triệu USD.".replace(".",",")]
            recipient=[owner,owner]
            message=[f"Please confirm the next customer milestone and an updated forecast for {row['name']}.",
                     f"Vui lòng xác nhận mốc trao đổi tiếp theo với khách hàng và cập nhật dự báo cho {row['name']}."]
        items.append(dict(recordId=key,level=ORDER[level],impact=impact,facts=facts,link=link,
                          recipient=recipient,message=message))
    items.sort(key=lambda item:(ORDER.index(item["level"]),-item["impact"]))
    return {"rule":rule,"items":items}


def answer(domain, queue, question, rows, selected, lang):
    q=normalize(question)
    if not re.search(r"\b(priorit(?:y|ies|ize)|urgent|immediate attention|what needs attention|what should i do first|uu tien|khan cap|can xu ly truoc|can xu ly ngay)\b",q):
        return None
    index=lang==1
    rule=queue["rule"]
    explicit=any(normalize(r["name"]) in q or (r.get("vi") and normalize(r["vi"]) in q)
                 or (domain in ("scm","erp") and re.search(r"(?<!\w)"+normalize(r["id"])+r"(?!\w)",q))
                 for r in rows)
    item=next((p for p in queue["items"] if not explicit or p["recordId"]==selected),None)
    if not item:
        return selected, ("No open priority for this selection.","Không có việc ưu tiên đang mở cho lựa chọn này.")[index]
    record=next(r for r in rows if r["id"]==item["recordId"])
    label=record.get("vi",record["name"]) if index else record["name"]
    parts=[label+" · "+item["facts"][index],rule["reason"][index],item["link"][index]]
    if re.search(r"\b(mail|email|contact|outreach|lien he|gui|trao doi)\b",q):
        parts.append(item["recipient"][index]+" · "+item["message"][index])
    else:
        parts.append(rule["action"][index])
    return item["recordId"],"\n".join(parts)
