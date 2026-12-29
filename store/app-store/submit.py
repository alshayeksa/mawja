"""يجهّز نسخة App Store ويقدّمها للمراجعة عبر App Store Connect API. يشغّله .github/workflows/asc-submit.yml.
لا يطبع بيانات التواصل مع المراجعين ولا أي سرّ."""
import hashlib, json, os, pathlib, re, time
import jwt, requests

HERE = pathlib.Path(__file__).parent
release = json.loads((HERE / "release.json").read_text(encoding="utf-8"))
MODE, BUILD = os.environ["MODE"], os.environ["BUILD"]
API = "https://api.appstoreconnect.apple.com/v1"
body = re.sub(r"-----(BEGIN|END) PRIVATE KEY-----|\s", "", os.environ["ASC_KEY_P8"])
PEM = "-----BEGIN PRIVATE KEY-----\n" + "\n".join(body[i:i + 64] for i in range(0, len(body), 64)) + "\n-----END PRIVATE KEY-----\n"


def call(method, path, data=None, ok=(200, 201, 204), **params):
    # Apple ترفض أحيانًا رمزًا صحيحًا بخطأ 401 عابر؛ الطلب المرفوض لم يُنفَّذ، فيُعاد برمز جديد.
    for attempt in range(5):
        now = int(time.time())
        token = jwt.encode({"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"},
                           PEM, algorithm="ES256", headers={"kid": os.environ["ASC_KEY_ID"]})
        r = requests.request(method, API + path, params=params, json={"data": data} if data is not None else None,
                             headers={"Authorization": "Bearer " + token}, timeout=60)
        if r.status_code != 401:
            break
        time.sleep(3 * (attempt + 1))
    if r.status_code not in ok:
        errors = r.json().get("errors", []) if r.content else []
        raise SystemExit(f"{method} {path}: {r.status_code} " + "; ".join(f"{e.get('code')}: {e.get('detail')} {json.dumps(e.get('meta', {}))[:1500]}" for e in errors))
    return r.json() if r.content else {}


app = call("GET", "/apps", **{"filter[bundleId]": "ai.alshaye.mawja"})["data"][0]["id"]
versions = call("GET", f"/apps/{app}/appStoreVersions", **{"filter[platform]": "IOS", "limit": 5})["data"]
for v in versions:
    print("version", v["attributes"]["versionString"], v["attributes"].get("appVersionState") or v["attributes"]["appStoreState"])

if MODE == "release":
    # ينشر النسخة المذكورة في release.json: فورًا إن كانت مقبولة، وإلا يجعل نشرها تلقائيًا عند القبول. لا يسحبها من المراجعة.
    v = next((v for v in versions if v["attributes"]["versionString"] == release["version"]), None)
    if not v:
        raise SystemExit("version not found")
    attached = call("GET", f"/appStoreVersions/{v['id']}/build")["data"]["attributes"]["version"]
    if attached != BUILD:
        raise SystemExit(f"version has build {attached}, not {BUILD}")
    state = v["attributes"].get("appVersionState") or v["attributes"]["appStoreState"]
    if state == "PENDING_DEVELOPER_RELEASE":
        call("POST", "/appStoreVersionReleaseRequests", {"type": "appStoreVersionReleaseRequests",
            "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": v["id"]}}}})
        print("RELEASE REQUESTED")
    elif state in ("WAITING_FOR_REVIEW", "IN_REVIEW"):
        call("PATCH", f"/appStoreVersions/{v['id']}", {"type": "appStoreVersions", "id": v["id"], "attributes": {"releaseType": "AFTER_APPROVAL"}})
    else:
        raise SystemExit(f"nothing to release in state {state}")
    after = call("GET", f"/appStoreVersions/{v['id']}")["data"]["attributes"]
    print("now", after["versionString"], after.get("appVersionState") or after["appStoreState"], "release type", after["releaseType"])
    raise SystemExit(0)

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

state_of = lambda v: v["attributes"].get("appVersionState") or v["attributes"]["appStoreState"]
# نسخة لم تُنشر بعد (عند المراجعة أو قيد التجهيز) يُعاد استعمالها ويُغيَّر رقمها: Apple لا تقبل نسختين مفتوحتين معًا.
OPEN = ("WAITING_FOR_REVIEW", "IN_REVIEW", "PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY")
version = next((v for v in versions if v["attributes"]["versionString"] == release["version"]), None) \
    or next((v for v in versions if state_of(v) in OPEN), None)
if not version:
    version = call("POST", "/appStoreVersions", {"type": "appStoreVersions",
        "attributes": {"platform": "IOS", "versionString": release["version"], "releaseType": release["releaseType"]},
        "relationships": {"app": {"data": {"type": "apps", "id": app}}}})["data"]
    print("created version", release["version"])
vid = version["id"]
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
call("PATCH", f"/appStoreVersions/{vid}", {"type": "appStoreVersions", "id": vid, "attributes": {"versionString": release["version"], "releaseType": release["releaseType"]}})
call("PATCH", f"/appStoreVersions/{vid}/relationships/build", {"type": "builds", "id": build})
print("version", release["version"], "build attached; release type", release["releaseType"])

# مجلد كل مقاس من الصور ونوع العرض المقابل له عند Apple
SHOTS = {"APP_IPHONE_67": "screenshots", "APP_IPHONE_61": "screenshots/iphone-6.1-6.3"}


def upload_screenshots(loc_id, lang):
    """يستبدل صور كل مقاس إن اختلفت عن الملفات، ويرفعها بترتيب أسمائها."""
    sets = {s["attributes"]["screenshotDisplayType"]: s["id"]
            for s in call("GET", f"/appStoreVersionLocalizations/{loc_id}/appScreenshotSets", limit=50)["data"]}
    print(lang, "screenshot sets:", sorted(sets))
    for kind, folder in SHOTS.items():
        files = [(f.name, f.read_bytes()) for f in sorted((HERE / folder / lang.split("-")[0]).glob("*.png"))]
        if not files:
            raise SystemExit(f"no screenshots in {folder} for {lang}")
        sums = [hashlib.md5(data).hexdigest() for _, data in files]
        set_id = sets.get(kind) or call("POST", "/appScreenshotSets", {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": kind},
            "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": loc_id}}}})["data"]["id"]
        listed = lambda: call("GET", f"/appScreenshotSets/{set_id}/appScreenshots", limit=50)["data"]
        delivery = lambda shot: (shot["attributes"].get("assetDeliveryState") or {}).get("state")
        current = listed()
        if [c["attributes"].get("sourceFileChecksum") for c in current] == sums and all(delivery(c) == "COMPLETE" for c in current):
            print(lang, kind, "unchanged")
            continue
        for old in current:
            call("DELETE", f"/appScreenshots/{old['id']}")
        ids = []
        for (name, data), md5 in zip(files, sums):
            shot = call("POST", "/appScreenshots", {"type": "appScreenshots", "attributes": {"fileName": name, "fileSize": len(data)},
                "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": set_id}}}})["data"]
            for op in shot["attributes"]["uploadOperations"]:
                part = data[op["offset"]:op["offset"] + op["length"]]
                requests.request(op["method"], op["url"], data=part, headers={h["name"]: h["value"] for h in op["requestHeaders"]}, timeout=120).raise_for_status()
            call("PATCH", f"/appScreenshots/{shot['id']}", {"type": "appScreenshots", "id": shot["id"], "attributes": {"uploaded": True, "sourceFileChecksum": md5}})
            ids.append(shot["id"])
        for _ in range(40):
            states = [delivery(c) for c in listed()]
            if "FAILED" in states:
                raise SystemExit(f"{lang} {kind}: a screenshot failed processing")
            if states == ["COMPLETE"] * len(files):
                break
            time.sleep(6)
        else:
            raise SystemExit(f"{lang} {kind}: screenshots are still processing {states}")
        call("PATCH", f"/appScreenshotSets/{set_id}/relationships/appScreenshots", [{"type": "appScreenshots", "id": i} for i in ids])
        print(lang, kind, "uploaded", len(files), flush=True)


for loc in call("GET", f"/appStoreVersions/{vid}/appStoreVersionLocalizations", limit=50)["data"]:
    lang = loc["attributes"]["locale"]
    texts = release["locales"].get(lang) or release["locales"].get(lang.split("-")[0])
    if not texts:
        print("no text for locale", lang)
        continue
    attributes = {"whatsNew": texts["whatsNew"]}
    description = loc["attributes"].get("description") or ""
    for old, new in texts["descriptionEdits"]:
        if new in description:
            continue
        if old in description:
            description = description.replace(old, new)
        else:
            raise SystemExit(f"{lang}: description sentence not found: {old[:60]}")
    attributes["description"] = description
    if texts.get("promotionalText"):
        attributes["promotionalText"] = texts["promotionalText"]
    call("PATCH", f"/appStoreVersionLocalizations/{loc['id']}", {"type": "appStoreVersionLocalizations", "id": loc["id"], "attributes": attributes})
    print("texts updated:", lang)
    upload_screenshots(loc["id"], lang)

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
