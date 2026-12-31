"""Read-only scenario models. Never fit individual personnel scores or authorize writes."""

from collections import Counter
from math import isfinite, sqrt, log
from statistics import fmean, median, linear_regression
from functools import lru_cache

from . import experts, scenarios


@lru_cache(maxsize=4)
def index(domain):
    docs = [
        (key, Counter(experts.words(" ".join(topic["title"] * 3 + topic["step"]))))
        for key, topic in experts.TOPICS.items()
        if key.startswith(domain + ".")
    ]
    df = Counter(word for _, doc in docs for word in doc)
    return docs, {k: 1 + log((len(docs) + 1) / (v + 1)) for k, v in df.items()}


def search(domain, query):
    docs, idf = index(domain)
    words = Counter(experts.words(query))

    def norm(c):
        return sqrt(sum((count * idf.get(term, 1)) ** 2 for term, count in c.items())) or 1

    length = norm(words)

    def similarity(doc):
        return sum(count * doc[k] * idf.get(k, 1) ** 2 for k, count in words.items()) / (
            length * norm(doc)
        )

    return sorted(((score, key) for key, doc in docs if (score := similarity(doc)) > 0), reverse=True)


def values(raw):
    if (
        not isinstance(raw, list)
        or not 4 <= len(raw) <= 60
        or not all(type(n) in (int, float) and -1e9 <= n <= 1e9 and isfinite(n) for n in raw)
    ):
        raise ValueError()
    return raw


def evaluate(domain, data):
    mode = data["mode"]
    vi = data.get("locale") == "vi-VN"

    def t(en, vn):
        return vn if vi else en

    if mode in ("search", "classify", "assistant"):
        q = data["query"]
        if not isinstance(q, str) or not q.strip() or len(q) > 400:
            raise ValueError()
        hits = search(domain, q)
        if not hits:
            return {
                "method": "TF-IDF",
                "points": [],
                "text": t("No matching topic", "Không có chủ đề phù hợp"),
            }
        top = experts.TOPICS[hits[0][1]]
        answer = top["specialist"] + " · " + top["step"][int(vi)]
        method = "TF-IDF · cosine"
        if mode == "assistant":
            from .area_engine import definition, model_reply

            area = definition(domain, top["layerId"])
            _, _, extra, provider = model_reply(domain, q, t("en-US", "vi-VN"), area, area["kind"], top)
            method += " · " + provider
            if extra:
                answer += "\n\n" + extra
        return dict(
            method=method,
            text=answer,
            topicId=top["id"],
            points=[
                (experts.TOPICS[k]["title"][int(vi)], round(s * 100, 2))
                for s, k in hits[: 1 if mode == "classify" else 4]
            ],
        )
    ys = values(data["series"])
    n = len(ys)

    def fit(items):
        return linear_regression(range(1, len(items) + 1), items)

    def linear(items):
        slope, offset = fit(items)
        return slope * (len(items) + 1) + offset

    if mode == "forecast":
        choices = {"OLS": linear, "Last": lambda data: data[-1], "MA(3)": lambda data: fmean(data[-3:])}
        errors = {k: fmean(abs(ys[i] - fn(ys[:i])) for i in range(3, n)) for k, fn in choices.items()}
        winner = min(errors, key=errors.get)
        method = winner + " · MAE " + str(round(errors[winner], 3))
        points = [(t("Next period", "Kỳ tiếp theo"), choices[winner](ys))]
        answer = t(
            "Lowest rolling validation error across three models. Use consecutive periods.",
            "Chọn sai số thấp nhất qua ba mô hình kiểm tra cuốn chiếu. Dùng số liệu theo kỳ liên tiếp.",
        )
    elif mode == "regression":
        xs = values(data["x"])
        if len(xs) != n or max(xs) - min(xs) < 1e-6:
            raise ValueError()
        m, c = linear_regression(xs, ys)
        method = "OLS"
        points = [("Y / X", m), ("Intercept", c)]
        answer = t(
            "Slope and intercept for paired data. This is an association, not a causal estimate.",
            "Hệ số góc và hệ số chặn trên từng cặp số liệu. Kết quả chỉ mô tả tương quan.",
        )
    elif mode == "cluster":
        method = "K-means · k = 2"
        points = scenarios.cluster(ys) if min(ys) != max(ys) else [(f"A · n={n}", ys[0])]
        answer = t(
            "Average per group, with sample count.", "Giá trị trung bình và số điểm của từng nhóm."
        )
    elif mode == "anomaly":
        mid = median(ys)
        mad = median([abs(y - mid) for y in ys])
        method = "MAD · 3.5"
        points = [(f"#{i+1}", y) for i, y in enumerate(ys) if 0.67449 * abs(y - mid) > 3.5 * mad]
        answer = (
            t("Outliers for manual verification", "Điểm cần đối chiếu thủ công")
            + " · "
            + str(len(points))
        )
    elif mode == "optimize":
        costs = values(data["x"])
        cap = data["budget"]
        if len(costs) != n or not all(type(v) == int and 1 <= v <= 10000 for v in [*costs, cap]):
            raise ValueError()
        best = [(0, ()) for _ in range(cap + 1)]
        for i, cost in enumerate(costs):
            for budget in range(cap, cost - 1, -1):
                score, picks = best[budget - cost]
                if score + ys[i] > best[budget][0]:
                    best[budget] = (score + ys[i], picks + (i,))
        total, picks = best[cap]
        points = [(f"#{i+1}", ys[i]) for i in picks]
        method = "0/1 Knapsack"
        answer = (
            t("Total benefit", "Tổng lợi ích")
            + f" {total:g} · "
            + t("Cost", "Chi phí")
            + f" {sum(costs[i] for i in picks)}/{cap}"
        )
    else:
        raise ValueError()
    return dict(method=method, points=[[k, round(v, 3)] for k, v in points], text=answer)
