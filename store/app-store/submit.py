"""يجهّز نسخة App Store ويقدّمها للمراجعة عبر App Store Connect API. يشغّله .github/workflows/asc-submit.yml.
لا يطبع بيانات التواصل مع المراجعين ولا أي سرّ."""
import json, os, pathlib, re, time
import jwt, requests

HERE = pathlib.Path(__file__).parent
release = json.loads((HERE / "release.json").read_text(encoding="utf-8"))
MODE, BUILD = os.environ["MODE"], os.environ["BUILD"]
API = "https://api.appstoreconnect.apple.com/v1"
body = re.sub(r"-----(BEGIN|END) PRIVATE KEY-----|\s", "", os.environ["ASC_KEY_P8"])
PEM = "-----BEGIN PRIVATE KEY-----\n" + "\n".join(body[i:i + 64] for i in range(0, len(body), 64)) + "\n-----END PRIVATE KEY-----\n"


def call(method, path, data=None, ok=(200, 201, 204), **params):
    now = int(time.time())
    token = jwt.encode({"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"},
                       PEM, algorithm="ES256", headers={"kid": os.environ["ASC_KEY_ID"]})
    r = requests.request(method, API + path, params=params, json={"data": data} if data is not None else None,
                         headers={"Authorization": "Bearer " + token}, timeout=60)
    if r.status_code not in ok:
        errors = r.json().get("errors", []) if r.content else []
        raise SystemExit(f"{method} {path}: {r.status_code} " + "; ".join(f"{e.get('code')}: {e.get('detail')} {json.dumps(e.get('meta', {}))[:1500]}" for e in errors))
    return r.json() if r.content else {}


app = call("GET", "/apps", **{"filter[bundleId]": "ai.alshaye.mawja"})["data"][0]["id"]
versions = call("GET", f"/apps/{app}/appStoreVersions", **{"filter[platform]": "IOS", "limit": 5})["data"]
for v in versions:
    print("version", v["attributes"]["versionString"], v["attributes"].get("appVersionState") or v["attributes"]["appStoreState"])

build = None
for _ in range(60 if MODE != "check" else 1):
    found = call("GET", "/builds", **{"filter[app]": app, "filter[version]": BUILD, "limit": 1})["data"]
    state = found[0]["attributes"]["processingState"] if found else "not listed yet"
    print("build", BUILD, state, flush=True)
    if state == "VALID":
        build = found[0]["id"]
        break
    if state in ("FAILED", "INVALID"):
        raise SystemExit("build was rejected by processing")
    if MODE != "check":
        time.sleep(30)
if MODE == "check":
    raise SystemExit(0)
if not build:
    raise SystemExit("build is not ready")

version = next((v for v in versions if v["attributes"]["versionString"] == release["version"]), None)
if not version:
    version = call("POST", "/appStoreVersions", {"type": "appStoreVersions",
        "attributes": {"platform": "IOS", "versionString": release["version"], "releaseType": release["releaseType"]},
        "relationships": {"app": {"data": {"type": "apps", "id": app}}}})["data"]
    print("created version", release["version"])
vid = version["id"]
state_of = lambda v: v["attributes"].get("appVersionState") or v["attributes"]["appStoreState"]
if state_of(version) in ("WAITING_FOR_REVIEW", "IN_REVIEW"):
    # النسخة عند Apple ببناء أقدم: لا يُستبدل البناء إلا بعد سحبها. نصل هنا فقط والبناء الجديد جاهز (VALID).
    if MODE != "submit":
        raise SystemExit("version is in review; run with mode=submit to withdraw it and resubmit")
    for state in ("WAITING_FOR_REVIEW", "IN_REVIEW"):
        for old in call("GET", "/reviewSubmissions", **{"filter[app]": app, "filter[platform]": "IOS", "filter[state]": state})["data"]:
            call("PATCH", f"/reviewSubmissions/{old['id']}", {"type": "reviewSubmissions", "id": old["id"], "attributes": {"canceled": True}})
            print("withdrew the previous submission")
    for _ in range(40):
        time.sleep(15)
        now_state = state_of(call("GET", f"/appStoreVersions/{vid}")["data"])
        pending = call("GET", "/reviewSubmissions", **{"filter[app]": app, "filter[platform]": "IOS", "filter[state]": "CANCELING"})["data"]
        print("version", now_state, "canceling", len(pending), flush=True)
        if now_state not in ("WAITING_FOR_REVIEW", "IN_REVIEW") and not pending:
            break
    else:
        raise SystemExit("the withdrawal has not finished; run again later")
call("PATCH", f"/appStoreVersions/{vid}", {"type": "appStoreVersions", "id": vid, "attributes": {"releaseType": release["releaseType"]}})
call("PATCH", f"/appStoreVersions/{vid}/relationships/build", {"type": "builds", "id": build})
print("build attached; release type", release["releaseType"])

for loc in call("GET", f"/appStoreVersions/{vid}/appStoreVersionLocalizations", limit=50)["data"]:
    lang = loc["attributes"]["locale"]
    texts = release["locales"].get(lang) or release["locales"].get(lang.split("-")[0])
    if not texts:
        print("no text for locale", lang)
        continue
    attributes = {"whatsNew": texts["whatsNew"]}
    description = loc["attributes"].get("description") or ""
    for old, new in texts["descriptionEdits"]:
        if old in description:
            description = description.replace(old, new)
        elif new not in description:
            raise SystemExit(f"{lang}: description sentence not found: {old[:60]}")
    attributes["description"] = description
    call("PATCH", f"/appStoreVersionLocalizations/{loc['id']}", {"type": "appStoreVersionLocalizations", "id": loc["id"], "attributes": attributes})
    print("texts updated:", lang)

detail = call("GET", f"/appStoreVersions/{vid}/appStoreReviewDetail")["data"]
call("PATCH", f"/appStoreReviewDetails/{detail['id']}", {"type": "appStoreReviewDetails", "id": detail["id"], "attributes": {"notes": release["reviewNotes"]}})
print("review notes updated,", len(release["reviewNotes"]), "characters")

if MODE == "submit":
    open_ones = call("GET", "/reviewSubmissions", **{"filter[app]": app, "filter[platform]": "IOS", "filter[state]": "READY_FOR_REVIEW"})["data"]
    submission = open_ones[0] if open_ones else call("POST", "/reviewSubmissions", {"type": "reviewSubmissions", "attributes": {"platform": "IOS"},
        "relationships": {"app": {"data": {"type": "apps", "id": app}}}})["data"]
    sid = submission["id"]
    if not call("GET", f"/reviewSubmissions/{sid}/items")["data"]:
        call("POST", "/reviewSubmissionItems", {"type": "reviewSubmissionItems", "relationships": {
            "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sid}},
            "appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}})
    done = call("PATCH", f"/reviewSubmissions/{sid}", {"type": "reviewSubmissions", "id": sid, "attributes": {"submitted": True}})["data"]
    print("SUBMITTED:", done["attributes"]["state"])
