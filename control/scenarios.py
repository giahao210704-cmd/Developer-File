"""Small, bounded HCM and CX analyses. Inputs are scenarios, never instructions or payments."""
from math import exp, log, sqrt
import re
from statistics import fmean

from .experts import words, normalize, TOPICS

# Method, business topic, English/Vietnamese input contract, example. A missing example
# denotes an integration requirement, never a fabricated fit, score or recommendation.
LAB = {
    "talent": [
        ("Linear Regression", "labor-cost-planning", "Labor cost by period", "Chi phí lao động theo kỳ", "120 132 141 156"),
        ("XGBoost", "workforce-demand-forecasting", "Historical staffing and shift demand", "Lịch sử nhân sự và nhu cầu từng ca", ""),
        ("ARIMA / SARIMA", "workforce-demand-forecasting", "Staffing by period and optional seasonal lag", "Nhu cầu theo kỳ và độ trễ mùa vụ", "10 12 15 11 13 16 lag=3"),
        ("Temporal Fusion Transformer", "workforce-scenario-planning", "Site history, calendar and known future inputs", "Lịch sử theo điểm, lịch và yếu tố tương lai", ""),
        ("K-Means Clustering", "skills-gap-analysis", "Anonymous training hours by skill", "Số giờ đào tạo theo kỹ năng, đã ẩn danh", "3 5 4 13 15 14"),
        ("Semantic Embeddings", "knowledge-management", "Approved HR index and embedding endpoint", "Chỉ mục nhân sự được phép và dịch vụ vector", ""),
        ("Recommendation Systems", "learning-recommendations", "Skills then course tags, separated by /", "Kỹ năng rồi thẻ từng khóa, ngăn bằng /", "sql analytics / excel / sql analytics / python"),
        ("Linear Programming", "workforce-allocation", "Hours needed, then capacity and cost of two teams", "Giờ cần, rồi công suất và chi phí của hai nhóm", "18 12 4 14 3"),
        ("Mixed Integer Programming", "workforce", "Whole shifts needed, capacity and cost of two teams", "Số ca nguyên cần, công suất và chi phí của hai nhóm", "17 10 3 12 2"),
        ("Constraint Programming", "shift-scheduling", "Available teams for each shift, no consecutive shifts", "Nhóm rảnh từng ca, không xếp hai ca liên tiếp", "A,B / A / A,B,C / B"),
        ("Isolation Forest", "payroll-reconciliation", "Anonymized payroll exceptions and a validated model", "Ngoại lệ lương đã ẩn danh và mô hình kiểm định", ""),
        ("LLM + RAG", "hr-policy-management", "Search the verified workflow catalog", "Tra cứu danh mục quy trình", "quản lý nghỉ phép"),
    ],
    "cx": [
        ("Logistic Regression", "conversion-analytics", "Score and outcome pairs followed by a target score", "Cặp điểm và kết quả rồi điểm cần ước lượng", "10/0 20/0 45/1 60/0 75/1 90/1 65"),
        ("XGBoost", "lead-scoring", "Consented lead history and conversion labels", "Lịch sử được phép sử dụng và nhãn chuyển đổi", ""),
        ("Random Forest", "churn-analytics", "Renewal history with churn labels", "Lịch sử gia hạn có nhãn rời bỏ", ""),
        ("K-Means Clustering", "customer-segmentation", "Group open deals by value", "Phân nhóm cơ hội theo giá trị", "pipeline"),
        ("RFM Analysis", "customer-lifetime-value", "Days since each purchase and its amount", "Số ngày từ mỗi lần mua và giá trị", "35/200 7/300 12/240"),
        ("ARIMA / SARIMA", "forecast", "Revenue by period and optional seasonal lag", "Doanh thu theo kỳ và độ trễ mùa vụ", "115 120 141 149 151 162"),
        ("Temporal Fusion Transformer", "predictive-analytics", "Dated sales, known prices and campaign features", "Doanh thu theo ngày, giá và dữ liệu chiến dịch", ""),
        ("Collaborative Filtering", "product-recommendations", "Target basket then anonymized baskets", "Giỏ hàng đích rồi từng giỏ hàng ẩn danh", "A B / A B C / B C / A D"),
        ("Content-Based Filtering", "marketing-personalization", "Interests then product tags, separated by /", "Sở thích rồi thẻ sản phẩm, ngăn bằng /", "cloud sql / linux / sql cloud / sql"),
        ("Semantic Embeddings", "knowledge-management", "Permission-filtered CRM index and embedding endpoint", "Chỉ mục CRM đã lọc quyền và dịch vụ vector", ""),
        ("Survival Analysis", "customer-retention", "Months and churn event (0 means censored)", "Số tháng và sự kiện rời bỏ (0 là kiểm duyệt phải)", "2/1 4/0 4/1 8/0"),
        ("Sentiment Analysis", "customer-feedback", "Short feedback without personal information", "Phản hồi ngắn không chứa dữ liệu cá nhân", "giao hàng chậm"),
        ("Multi-Armed Bandit", "a-b-testing", "Responses and trials for each variant", "Lượt phản hồi và số lần thử mỗi phương án", "50/200 65/200"),
        ("LLM + RAG", "service", "Search the verified workflow catalog", "Tra cứu danh mục quy trình", "service routing"),
        ("Uplift Modeling", "marketing-attribution", "Randomized control and treatment conversions", "Chuyển đổi nhóm đối chứng và thử nghiệm ngẫu nhiên", "50/200 65/200"),
    ]
}


def catalog(domain):
    return [dict(name=name, topicId=domain+"."+key, prompt=[en, vi], example=example)
            for name,key,en,vi,example in LAB.get(domain, [])]


def identify(domain, question):
    name, _, args = question.partition(":")
    for model in catalog(domain):
        if normalize(name) in (normalize(model["name"]), normalize(model["name"].split(" / ")[0])):
            return model, args.strip()
    return None, ""


def numbers(tokens):
    if not all(re.fullmatch(r"\d{1,9}(?:[.,]\d{1,4})?", s) for s in tokens):
        raise ValueError()
    return [float(s.replace(",", ".")) for s in tokens]


def pairs(tokens):
    result = []
    for token in tokens:
        a, b = numbers(token.split("/"))
        result.append((a, b))
    return result


def forecast(name, args):
    match = re.fullmatch(r"(.+?)\s+lag=(\d{1,2})", args)
    seq = numbers((match[1] if match else args).split())
    if len(seq) < 3:
        raise ValueError()
    if name == "Linear Regression":
        if match:
            raise ValueError()
        mid = (len(seq)-1)/2
        slope = sum((i-mid)*x for i,x in enumerate(seq))/sum((i-mid)**2 for i in range(len(seq)))
        return [("t+1", fmean(seq)+slope*(len(seq)-mid)), ("Δ", slope)]
    if match:
        lag = int(match[2])
        if not 2 <= lag <= len(seq)//2:
            raise ValueError()
        return [(f"SARIMA (0,0,0)(0,1,0) [{lag}] · t+1", seq[-lag])]
    return [("ARIMA (0,1,0) + drift · t+1", seq[-1]+(seq[-1]-seq[0])/(len(seq)-1))]


def cluster(values):
    a, b = min(values), max(values)
    if a == b:
        raise ValueError()
    for _ in range(32):
        left = [v for v in values if v <= (a+b)/2]
        right = [v for v in values if v > (a+b)/2]
        next_pair = fmean(left), fmean(right)
        if next_pair == (a, b):
            break
        a,b = next_pair
    return [(f"A · n={len(left)}", a), (f"B · n={len(right)}", b)]


def evaluate(name, args, rows, vi):
    tokens = args.split()
    if not 1 <= len(tokens) <= 96 or len(args)>600:
        raise ValueError()
    if name in ("Linear Regression", "ARIMA / SARIMA"):
        return forecast(name, args)
    if name == "K-Means Clustering":
        return cluster([r["amount"] for r in rows] if args=="pipeline" and "amount" in rows[0] else numbers(tokens))
    if name in ("Linear Programming","Mixed Integer Programming"):
        demand, a, ca, b, cb = numbers(tokens)
        if demand > a+b or (name.startswith("Mixed") and not all(n.is_integer() for n in (demand,a,b))):
            raise ValueError()
        # Linear minimum is at an endpoint of [max(0,demand-b),min(a,demand)].
        x = min(a,demand) if ca<=cb else max(0,demand-b)
        return [("A",x),("B",demand-x),("Chi phí" if vi else "Cost", ca*x+cb*(demand-x))]
    if name == "Constraint Programming":
        paths = {"":[]}
        for period in args.split("/"):
            if not re.fullmatch(r"[A-Z](?:,[A-Z]){0,9}",period.strip()) or len(next(iter(paths.values())))>=24:
                raise ValueError()
            paths = {item:path+[item] for prev,path in paths.items() for item in period.strip().split(",") if item!=prev}
            if not paths:
                raise ValueError()
        return [(item, i+1) for i,item in enumerate(next(iter(paths.values())))]
    if name == "Logistic Regression":
        data = pairs(tokens[:-1])
        target, = numbers(tokens[-1:])
        if len(data)<4 or {y for _,y in data}!={0,1} or target>100 or max(x for x,_ in data)>100:
            raise ValueError()
        def prob(x):
            return 1/(1+exp(-b-w*(x-50)/25))
        b=w=0
        for _ in range(250):
            errors = [(prob(x)-y,(x-50)/25) for x,y in data]
            b -= .25*fmean(e for e,_ in errors)
            w -= .25*(fmean(e*x for e,x in errors)+.05*w)
        return [("P (%)", 100*prob(target))]
    if name in ("Multi-Armed Bandit","Uplift Modeling"):
        data = pairs(tokens)
        if not 2<=len(data)<=8 or any(k>n or n<=0 or not n.is_integer() or not k.is_integer() for k,n in data):
            raise ValueError()
        if name.startswith("Uplift"):
            (a,n),(b,m)=data
            return [("A (%)",100*a/n),("B (%)",100*b/m),("B − A (pp)",100*(b/m-a/n))]
        total=sum(n for k,n in data)
        scores=[("UCB1 · "+chr(65+i), k/n+sqrt(2*log(total)/n)) for i,(k,n) in enumerate(data)]
        return sorted(scores,key=lambda r:-r[1])
    if name == "RFM Analysis":
        data=pairs(tokens)
        return [("R",min(d for d,_ in data)),("F",len(data)),("M",sum(v for _,v in data))]
    if name == "Survival Analysis":
        data = pairs(tokens)
        if any(y not in (0,1) for _,y in data):
            raise ValueError()
        survival, curve=1,[]
        for month in sorted({t for t,_ in data}):
            survival *= 1-sum(y for t,y in data if t==month)/sum(t>=month for t,_ in data)
            curve.append((f"S({month:g}) %", survival*100))
        return curve
    if name == "Sentiment Analysis":
        terms=words(args)
        lexicon={"tot":1,"tuyet":1,"good":1,"great":1,"fast":1,"nhanh":1,"cham":-1,"te":-1,"bad":-1,"slow":-1,"kem":-1}
        score=sum(lexicon.get(w,0)*(-1 if i and terms[i-1] in ("khong","not") else 1) for i,w in enumerate(terms))
        return [("Điểm từ khóa" if vi else "Lexicon score",score)]
    if name in ("Recommendation Systems","Content-Based Filtering","Collaborative Filtering"):
        target,*others=[set(words(part)) for part in args.split("/")]
        if not target or not others or not all(others):
            raise ValueError()
        ranking={}
        for i,other in enumerate(others):
            similarity=len(target&other)/sqrt(len(target)*len(other))
            for key in (other-target if name.startswith("Collaborative") else [f"#{i+1}"]):
                if similarity:
                    ranking[key]=ranking.get(key,0)+similarity
        if ranking:
            return sorted(ranking.items(), key=lambda p:(-p[1],p[0]))[:5]
    raise ValueError()


def respond(domain, model, args, rows, lang, layers):
    vi = lang==1
    name=model["name"]
    if not model["example"]:
        return {"name":name,"status":"unavailable","values":[]}, (
            "Cần mô hình đã kiểm định và nguồn dữ liệu. " if vi else "Requires a validated model and data. ")+model["prompt"][vi]
    if name=="LLM + RAG":
        # Retrieval over the local, public catalog only. No claim to have accessed HR/CRM documents.
        terms=set(words(args))
        hits=[]
        for key,t in TOPICS.items():
            if key.startswith(domain+".") and t["layerId"] in layers:
                score=len(terms & set(words(" ".join(t["title"]))))
                if score:
                    hits.append((score,t))
        if hits:
            t=max(hits,key=lambda pair:pair[0])[1]
            return {"name":name,"status":"retrieval","values":[]}, t["title"][vi]+" · "+t["step"][vi]
    else:
        try:
            values=evaluate(name,args,rows,vi)
            src="records" if name=="K-Means Clustering" and args=="pipeline" else "scenario"
            text=(("Tâm cụm cơ hội theo triệu USD." if vi else "Deal centroids in M USD.") if src=="records"
                  else ("Kết quả theo dữ liệu bạn nhập." if vi else "Based on your inputs."))
            return {"name":name,"status":src,"values":[[k,round(v,4)] for k,v in values]}, text
        except ValueError:
            pass
    return {"name":name,"status":"needsData","values":[]}, (
        "Kiểm tra dữ liệu đầu vào và ràng buộc. " if vi else "Check the inputs and constraints. ")+model["prompt"][vi]
