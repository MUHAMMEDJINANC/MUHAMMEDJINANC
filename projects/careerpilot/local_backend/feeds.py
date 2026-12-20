"""Read-only, bounded public ATS discovery for the portable install."""
import json, re, html
from urllib.parse import quote, urlsplit
import httpx

PROVIDERS=("Greenhouse","Lever","Lever EU","Ashby")
BOARD=re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$")
def valid_source(source):
    return isinstance(source,dict) and source.get("provider") in PROVIDERS and isinstance(source.get("board"),str) and bool(BOARD.fullmatch(source["board"])) and isinstance(source.get("company"),str) and 0<len(source["company"].strip())<=120 and isinstance(source.get("enabled"),bool)
def url_for(source):
    b=quote(source["board"],safe="")
    return {"Greenhouse":f"https://boards-api.greenhouse.io/v1/boards/{b}/jobs?content=true","Lever":f"https://api.lever.co/v0/postings/{b}?mode=json","Lever EU":f"https://api.eu.lever.co/v0/postings/{b}?mode=json","Ashby":f"https://api.ashbyhq.com/posting-api/job-board/{b}"}[source["provider"]]
def plain(value,limit=7000):
    text=html.unescape(str(value or ""))
    text=re.sub(r"</?(?:p|div|li|br|h[1-6]|ul|ol)[^>]*>","\n",text,flags=re.I)
    return re.sub(r"[^\S\n]+"," ",re.sub(r"<[^>]{0,500}>"," ",text)).strip()[:limit]
def https(value):
    try:
        u=urlsplit(value)
        return value if u.scheme=="https" and u.hostname and not u.username and not u.password and len(value)<=2048 else ""
    except (ValueError,TypeError,AttributeError):return ""
def mode(value,location="",remote=False):
    if remote or re.search(r"\bremote\b",str(value or "")+" "+str(location or ""),re.I):return "Remote"
    if re.search(r"hybrid",str(value or ""),re.I):return "Hybrid"
    if re.search(r"on.?site|in.?office",str(value or ""),re.I):return "Onsite"
    return "Any"
def normalize(source,payload):
    p=source["provider"]
    jobs=payload if p.startswith("Lever") else payload.get("jobs") if isinstance(payload,dict) else None
    if not isinstance(jobs,list):raise ValueError("Unexpected feed format")
    results=[]
    for j in jobs[:350]:
        if not isinstance(j,dict):continue
        if p=="Ashby" and j.get("isListed") is False:continue
        if p=="Greenhouse" and "internal_job_id" in j and j["internal_job_id"] is None:continue
        if p=="Greenhouse":
            title=j.get("title");loc=(j.get("location") or {}).get("name","");desc=j.get("content");link=j.get("absolute_url");external=j.get("id");work=mode("",loc);posted=j.get("first_published") or j.get("updated_at","")
        elif p.startswith("Lever"):
            title=j.get("text");loc=(j.get("categories") or {}).get("location","")
            desc="\n\n".join(map(str,filter(None,[j.get("descriptionPlain") or j.get("description"),*[str(x.get("text",""))+"\n"+str(x.get("content","")) for x in (j.get("lists") or [])[:12] if isinstance(x,dict)],j.get("additionalPlain") or j.get("additional")])))
            link=j.get("applyUrl") or j.get("hostedUrl");external=j.get("id");work=mode(j.get("workplaceType"),loc);posted=""
        else:
            title=j.get("title");loc=", ".join(str(x) for x in [j.get("location"),*[x.get("location") for x in (j.get("secondaryLocations") or [])[:5] if isinstance(x,dict)]] if x)
            desc=j.get("descriptionPlain") or j.get("descriptionHtml");link=j.get("applyUrl") or j.get("jobUrl");external=j.get("id") or j.get("jobUrl");work=mode(j.get("workplaceType"),loc,j.get("isRemote") is True);posted=j.get("publishedAt","")
        title=plain(title,120);link=https(link)
        if not title or not link:continue
        results.append(dict(title=title,company=source["company"],location=plain(loc,500),workMode=work,description=plain(desc),url=link,sourceKey=p+":"+source["board"]+":"+str(external or link)[:240],portal=p,sourceId=source["id"],postedAt=str(posted or "")[:50],skills="",minExperience="",email=""))
    return dict(jobs=results,total=len(jobs),truncated=len(jobs)>350)
async def read_feed(source):
    try:
        async with httpx.AsyncClient(timeout=18,follow_redirects=False) as client:
            async with client.stream("GET",url_for(source),headers={"Accept":"application/json"}) as response:
                if response.status_code==429:raise ValueError("Provider rate limit reached. Wait before scanning again.")
                if response.status_code==404:raise ValueError("Job board not found. Verify the board name.")
                if response.status_code!=200:raise ValueError(f"Provider returned HTTP {response.status_code}. Try again later.")
                data=bytearray()
                async for part in response.aiter_bytes():
                    data.extend(part)
                    if len(data)>10*1024*1024:raise ValueError("Feed is too large. Choose a smaller employer feed.")
        return normalize(source,json.loads(data))
    except httpx.TimeoutException:raise ValueError("Provider timed out. Try again later.")
    except httpx.HTTPError:raise ValueError("Provider could not be reached. Try again later.")
    except json.JSONDecodeError:raise ValueError("Provider returned invalid feed data.")
