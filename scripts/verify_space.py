"""3D 우주방위대 검증. 먼저 npm run build. 실행: python3 scripts/verify_space.py"""
import subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "screenshots"
BASE = "http://127.0.0.1:4185/?q=high"
ok = bad = 0

def check(name, cond, detail=""):
    global ok, bad
    ok, bad = (ok + 1, bad) if cond else (ok, bad + 1)
    print("PASS" if cond else "FAIL", name, detail, flush=True)

def ready(p, view):
    p.wait_for_selector(f"[data-testid=space][data-view={view}][data-busy=false]", timeout=60000)

def run(b, name, **ctx):
    c = b.new_context(locale="ko-KR", **ctx)
    p = c.new_page()
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" and "health" not in str(m.location) else None)
    shot = lambda k: p.screenshot(path=str(OUT / f"space-{name}-{k}.png"))
    US = [{"ticker": "PLTR", "name": "Palantir Technologies Inc.", "exchange": "Nasdaq"}]
    p.route("**/api/stocks*", lambda r: r.fulfill(json={"ok": True, "items": US if "PAL" in r.request.url.upper() else []}))
    p.goto(BASE)
    ready(p, "map"); p.wait_for_timeout(2500)
    check(f"{name} 행성 이름표", p.locator("[data-testid^=planet-]:visible").count() >= 4)
    shot("1map")
    p.click("[data-testid=space-dress]"); p.click("[data-testid=suit-3]"); p.click("[data-testid=role-comms]"); p.wait_for_timeout(2500); shot("2dress")
    p.keyboard.press("Escape"); ready(p, "map")
    p.fill("[data-testid=space-code]", "005930"); p.press("[data-testid=space-code]", "Enter")
    ready(p, "planet"); p.wait_for_timeout(2500)
    check(f"{name} 종목번호로 착륙", p.get_by_text("삼성전자").first.is_visible()); shot("3planet")
    p.click("[data-testid=act-checkin]"); p.click("[data-testid=mood-hold]")
    check(f"{name} 생존 신고", p.locator("[data-testid=checkin-done]").is_visible()); p.keyboard.press("Escape")
    p.click("[data-testid=act-reason]"); p.wait_for_selector("[data-testid=sheet-reason]", timeout=30000)
    p.fill("[data-testid=reason-text]", "배당과 반도체 회복을 보고 샀다"); p.click("[data-testid=reason-bury]")
    hidden = p.get_by_text("배당과 반도체").count() == 0
    p.wait_for_timeout(600); shot("4reason")
    p.click("[data-testid=reason-open]")
    check(f"{name} 이유 캡슐 묻고 열기", hidden and p.get_by_text("배당과 반도체").is_visible()); p.keyboard.press("Escape")
    p.dispatch_event("[data-testid=spot-elevator]", "click"); p.wait_for_selector("[data-testid=sheet-elevator]", timeout=30000)
    p.fill("[data-testid=my-avg]", "150000")
    check(f"{name} 내 층 15층", "15층" in p.inner_text("[data-testid=my-floor]")); p.wait_for_timeout(800); shot("5elevator"); p.keyboard.press("Escape")
    p.click("[data-testid=act-rope]"); p.wait_for_timeout(4000)
    done = False
    for i in range(400):
        p.dispatch_event("[data-testid=pull]", "pointerdown")
        if i == 9: shot("6pull")
        if p.evaluate("()=>document.querySelector('[data-testid=pull-bar]').style.transform") == "scaleX(1)": done = True; break
        p.wait_for_timeout(30)
    p.wait_for_selector("[data-testid=space-toast]", timeout=60000)
    check(f"{name} 영차 밧줄 구조 성공", done and "1명" in p.inner_text("[data-testid=space-toast]")); shot("7rescued")
    print("     그리는 양", p.evaluate("()=>document.querySelector('canvas').stats()"))
    p.click("[data-testid=pull-stop]")
    yaw = lambda: p.evaluate("()=>document.querySelector('canvas').stats().yaw")
    y0 = yaw()
    for _ in range(6): p.click("[data-testid=turn-right]"); p.wait_for_timeout(700)
    p.wait_for_timeout(900); check(f"{name} 한 바퀴 회전", yaw() - y0 > 6, f"{yaw()-y0:.2f}")
    bx = p.locator("canvas").bounding_box(); cx, cy = bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] * .3
    p.mouse.move(cx, cy); p.mouse.down(); [p.mouse.move(cx - i * 12, cy) for i in range(12)]; p.mouse.up(); p.wait_for_timeout(1500)
    check(f"{name} 손가락으로 회전", yaw() - y0 > 7)
    p.dispatch_event("[data-testid=spot-snack]", "click"); p.wait_for_selector("text=붕어빵을 돌렸어요", timeout=90000); p.wait_for_timeout(2500); shot("7back")
    check(f"{name} 붕어빵 수레", True)
    p.click("[data-testid=act-base]"); ready(p, "base"); p.wait_for_timeout(1500)
    p.fill("[data-testid=comms-input]", "영차영차"); p.click("[data-testid=comms-send]"); p.wait_for_timeout(700)
    check(f"{name} 통신실 채팅", "영차영차" in p.inner_text("[data-testid=comms-list]")); shot("8base")
    p.go_back(); ready(p, "planet"); p.wait_for_timeout(1200); p.go_back(); ready(p, "map"); p.wait_for_timeout(500)
    check(f"{name} 폰 뒤로 가기", p.url.startswith("http://127.0.0.1:4185"))
    for w in ("apple", "카카오", "tesla"):
        p.fill("[data-testid=space-code]", w); p.wait_for_timeout(500); p.press("[data-testid=space-code]", "Enter"); p.wait_for_timeout(500)
        if p.get_attribute("[data-testid=space]", "data-busy") == "true": ready(p, "planet"); p.wait_for_timeout(600); p.click("[data-testid=space-back]"); ready(p, "map"); good = True
        else: good = False
        check(f"{name} 이름 검색 {w}", good)
    p.fill("[data-testid=space-code]", "palantir"); p.wait_for_selector("[data-testid=us-PLTR]"); p.click("[data-testid=us-PLTR]")
    check(f"{name} 미국 종목 이름 자동", p.input_value("[data-testid=new-name]").startswith("Palantir")); p.keyboard.press("Escape")
    p.fill("[data-testid=space-code]", "ZZZZZ"); p.wait_for_selector("[data-testid=space-unlisted]"); check(f"{name} 없는 티커 막기", p.locator("[data-testid=space-found]").count() == 0)
    p.fill("[data-testid=space-code]", "")
    p.dispatch_event("[data-testid=planet-005930]", "click")
    check(f"{name} 재방문 바로 가기", p.locator("[data-testid=go-direct]").is_visible()); p.wait_for_timeout(400); shot("9card"); p.keyboard.press("Escape")
    p.fill("[data-testid=space-code]", "35900"); p.wait_for_timeout(300); shot("10unknown"); p.click("[data-testid=space-found]")
    p.click("[data-testid=new-submit]"); check(f"{name} 빈 종목명 막기", p.get_by_text("종목명을 적어 주세요.").is_visible())
    p.fill("[data-testid=new-name]", "시험 행성"); p.fill("[data-testid=new-price]", "70,000"); p.fill("[data-testid=new-founder]", "지현"); shot("11create")
    p.click("[data-testid=new-submit]"); ready(p, "planet"); p.wait_for_timeout(1000)
    check(f"{name} 새 행성 개척", p.get_by_text("시험 행성").first.is_visible()); shot("12founded")
    p.reload(); ready(p, "map"); check(f"{name} 새로고침 뒤 유지", p.locator("[data-testid=planet-035900]").count() == 1)
    p.dispatch_event("[data-testid=planet-035900]", "click"); p.click("[data-testid=card-star]"); p.click("[data-testid=rename]"); p.fill("[data-testid=rename-input]", "고친 행성"); p.click("[data-testid=rename-save]")
    check(f"{name} 행성 이름 고치기", "고친 행성" in p.inner_text("[data-testid=planet-card]")); p.keyboard.press("Escape")
    p.click(f"[data-testid={'tabbar' if name != 'desktop' else 'tab'}-compass]"); p.wait_for_selector("[data-testid=station][data-ready=true]"); p.wait_for_timeout(3500); shot("s1station")
    def spot(k): p.dispatch_event(f"[data-testid=spot-{k}]", "click"); p.wait_for_selector(f"[data-testid=st-{k}]", timeout=40000); p.wait_for_timeout(900)
    spot("telescope"); shot("s2telescope"); p.keyboard.press("Escape")
    spot("signal"); [p.click(f"[data-testid={k}]") for k in ("yes", "no", "yes", "yes", "yes")]; check(f"{name} 점검 신호등", "1개" in p.inner_text("[data-testid=signal-result]")); shot("s3signal"); p.keyboard.press("Escape")
    spot("comet"); p.fill("[data-testid=event-name]", "실적 발표"); p.fill("[data-testid=event-date]", "2027-01-08"); p.click("[data-testid=event-add]"); check(f"{name} 일정 추가", p.get_by_text("실적 발표").first.is_visible()); shot("s4comet"); p.keyboard.press("Escape")
    spot("post"); shot("s5post"); p.keyboard.press("Escape")
    spot("school"); [p.click("[data-testid=school-next]") for _ in range(3)]; p.click("[data-testid=quiz-no]"); check(f"{name} 주식학교 문제", "맞아요" in p.inner_text("[data-testid=quiz-note]")); shot("s6school"); p.keyboard.press("Escape")
    spot("stars"); check(f"{name} 별자리", p.get_by_text("고친 행성").is_visible()); shot("s7stars"); p.get_by_text("고친 행성").click(); ready(p, "base"); check(f"{name} 별자리에서 통신실로", p.get_by_text("고친 행성").first.is_visible())
    p.click("[data-testid=space-back]"); ready(p, "planet"); p.wait_for_timeout(900); p.click("[data-testid=space-back]"); ready(p, "map")
    p.dispatch_event("[data-testid=planet-035900]", "click"); p.click("[data-testid=delete]"); p.click("[data-testid=delete]"); p.wait_for_timeout(300)
    check(f"{name} 행성 지우기", p.locator("[data-testid=planet-035900]").count() == 0)
    tiny = p.evaluate("()=>[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<13).map(e=>e.textContent.slice(0,12))")
    check(f"{name} 13px 미만 글씨 없음", not tiny, str(tiny[:4]))
    check(f"{name} 글꼴 적용", p.evaluate("()=>document.fonts.check('16px Jua','영')&&document.fonts.check('16px \"Pretendard Variable\"','영')"))
    small = p.evaluate("()=>[...document.querySelectorAll('.sp-root button')].filter(b=>b.offsetParent&&b.offsetHeight<44).length")
    check(f"{name} 지도 버튼 44px 이상", small == 0, str(small))
    check(f"{name} 가로 넘침 없음", p.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"))
    p.click("[data-testid=space-list]"); check(f"{name} 목록 전환", p.locator("[data-testid=to-3d]").is_visible())
    check(f"{name} 콘솔 오류 없음", not errs, "; ".join(errs[:3]))
    c.close()

srv = subprocess.Popen(["npx", "vite", "preview", "--port", "4185", "--strictPort"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    time.sleep(3)
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        which = sys.argv[1:] or ["mobile", "fold", "desktop"]
        if "mobile" in which: run(b, "mobile", viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1)
        if "desktop" in which: run(b, "desktop", viewport={"width": 1280, "height": 800})
        if "fold" in which: run(b, "fold", viewport={"width": 740, "height": 820}, has_touch=True, is_mobile=True)
        b.close()
finally:
    srv.terminate()
print(f"{ok}/{ok + bad} 통과")
sys.exit(bool(bad))
