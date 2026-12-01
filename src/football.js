// ---------------------------------------------------------------- Football rooms (type "football")
// Live NFL scores, trades & roster moves, and all NFL news from ESPN, shown above the room's normal chat.
// Loaded at most every 5 minutes while the room is open (nothing is stored in the database).
const FB_SCORES = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
const FB_NEWS = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=50";
const FB_RSS = "https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent("https://www.espn.com/espn/rss/nfl/news");
const FB_MOVES = /\b(trade[sd]?|trading|release[sd]?|cut[s]?|waive[sd]?|waivers|sign(s|ed|ing)?|re-sign|acquir(e|es|ed)|deal|contract|extension|claim(ed)?|activate[sd]?|injured reserve|IR|practice squad|elevate[sd]?|promote[sd]?)\b/i;
const isFootballRoom = r => !!(r && r.type === "football");
const fbSafeUrl = u => /^https:\/\//.test(String(u || "")) ? u : "";
const fbText = t => String(t || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
S.fb = {news:[], games:[], week:"", at:0, loading:false, err:"", tab:"scores", teams:{}};
const NFL_TEAMS = {ARI:"Cardinals",ATL:"Falcons",BAL:"Ravens",BUF:"Bills",CAR:"Panthers",CHI:"Bears",CIN:"Bengals",CLE:"Browns",DAL:"Cowboys",DEN:"Broncos",DET:"Lions",GB:"Packers",HOU:"Texans",IND:"Colts",JAX:"Jaguars",KC:"Chiefs",LAC:"Chargers",LAR:"Rams",LV:"Raiders",MIA:"Dolphins",MIN:"Vikings",NE:"Patriots",NO:"Saints",NYG:"Giants",NYJ:"Jets",PHI:"Eagles",PIT:"Steelers",SEA:"Seahawks",SF:"49ers",TB:"Buccaneers",TEN:"Titans",WSH:"Commanders"};
const myTeam = () => prefs.fbTeam || "";
async function loadFootball(force){
  const fb = S.fb;
  // Every 30 seconds while a game is live, otherwise every 5 minutes.
  const live = fb.games.some(g => g.state === "in");
  if (fb.loading || (!force && Date.now() - fb.at < (live ? 30 : 300) * 1000)) return;
  fb.loading = true; fb.err = ""; if (force) need("msgs");
  const getJson = async u => { const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };
  const [sc, nw] = await Promise.allSettled([getJson(FB_SCORES), getJson(FB_NEWS)]);
  if (sc.status === "fulfilled"){
    const v = sc.value; fb.week = v.week && v.week.number ? "Week " + v.week.number : "";
    fb.games = (v.events || []).map(ev => { const c = (ev.competitions || [])[0] || {}, st = (ev.status && ev.status.type) || {};
      const team = side => { const t = (c.competitors || []).find(x => x.homeAway === side) || {}; const tm = t.team || {};
        const rec = (t.records || []).find(r => r.type === "total" || r.name === "overall") || (t.records || [])[0];
        return {abbr:tm.abbreviation || "?", name:tm.shortDisplayName || tm.displayName || NFL_TEAMS[tm.abbreviation] || "", logo:fbSafeUrl(tm.logo), score:t.score, win:!!t.winner, rec:rec ? rec.summary : ""}; };
      const tv = ((c.broadcasts || [])[0] || {}).names, link = ((ev.links || []).find(l => (l.rel || []).includes("summary")) || (ev.links || [])[0] || {}).href;
      return {away:team("away"), home:team("home"), state:st.state || "pre", detail:st.shortDetail || "", when:ev.date ? Date.parse(ev.date) : 0, tv:tv ? tv.join(", ") : "", link:fbSafeUrl(link)}; });
  }
  let news = [];
  if (nw.status === "fulfilled") news = (nw.value.articles || []).map(a => ({title:fbText(a.headline), desc:fbText(a.description),
    link:fbSafeUrl(a.links && a.links.web && a.links.web.href), img:fbSafeUrl(a.images && a.images[0] && a.images[0].url), at:a.published ? Date.parse(a.published) : 0}));
  if (!news.length){ // backup source: ESPN's RSS feed through rss2json
    try{ const j = await getJson(FB_RSS); news = (j.items || []).map(i => ({title:fbText(i.title), desc:fbText(i.description).slice(0, 220), link:fbSafeUrl(i.link), img:fbSafeUrl(i.thumbnail), at:i.pubDate ? Date.parse(i.pubDate.replace(" ", "T") + "Z") : 0})); }catch(e){}
  }
  if (news.length) fb.news = news.filter(n => n.title);
  if (sc.status !== "fulfilled" && !news.length) fb.err = "Couldn't reach ESPN right now. Try refreshing in a minute.";
  fb.at = Date.now(); fb.loading = false; need("msgs");
}
function fbAgo(t){ if (!t) return ""; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago"; }
function footballEl(){
  loadFootball(false);
  const fb = S.fb, collapsed = !!prefs.fbCollapsed;
  const mine = myTeam(), tabs = [["scores", "🏟️ Scores"], ["moves", "🔁 Trades & moves"], ["news", "📰 All news"]];
  if (mine) tabs.splice(1, 0, ["mine", "⭐ " + (NFL_TEAMS[mine] || mine)]);
  if (fb.tab === "mine" && !mine) fb.tab = "scores";
  const liveN = fb.games.filter(g => g.state === "in").length;
  const head = h("div",{class:"fbhead"},
    h("b",{class:"fbtitle",text:"🏈 NFL" + (fb.week ? " · " + fb.week : "")}),
    liveN ? h("span",{class:"fblive",text:"LIVE " + liveN}) : null,
    collapsed ? null : h("div",{class:"fbtabs"}, tabs.map(([k, label]) => h("button",{class:"fbtab" + (fb.tab === k ? " on" : ""), onclick:() => { fb.tab = k; need("msgs"); }}, label))),
    h("span",{class:"fbupd",text: fb.loading ? "Updating…" : fb.at ? "Updated " + fbAgo(fb.at) : ""}),
    collapsed ? null : h("button",{class:"fbbtn fbteam-btn", title:"Pick your team", onclick:fbTeamPicker}, mine ? "⭐ " + mine : "⭐ Pick team"),
    collapsed ? null : h("button",{class:"fbbtn", title:"Refresh", onclick:() => loadFootball(true)}, "↻"),
    h("button",{class:"fbbtn", title: collapsed ? "Show" : "Hide", onclick:() => { prefs.fbCollapsed = !collapsed; savePrefs(); need("msgs"); }}, collapsed ? "▾" : "▴"));
  const wrap = h("div",{class:"fbwrap"}, head);
  if (collapsed) return wrap;
  const body = h("div",{class:"fbbody"}); wrap.append(body);
  if (fb.err){ body.append(h("p",{class:"note",text:fb.err})); return wrap; }
  if (!fb.at && fb.loading){ body.append(h("p",{class:"note",text:"Loading from ESPN…"})); return wrap; }
  if (fb.tab === "scores"){
    if (!fb.games.length){ body.append(h("p",{class:"note",text:"No NFL games this week right now."})); return wrap; }
    const order = {in:0, pre:1, post:2}, isMine = g => mine && (g.home.abbr === mine || g.away.abbr === mine);
    const games = fb.games.slice().sort((a, b) => (isMine(b) - isMine(a)) || (order[a.state] - order[b.state]) || (a.when - b.when));
    body.append(h("div",{class:"fbgames"}, games.map(g => {
      const row = t => h("div",{class:"fbteam" + (t.win ? " win" : "") + (t.abbr === mine ? " mine" : "")}, t.logo ? h("img",{src:t.logo, alt:"", referrerpolicy:"no-referrer", loading:"lazy"}) : h("span",{class:"fbnologo"}),
        h("span",{class:"fbabbr"}, t.abbr, t.rec ? h("small",{text:" " + t.rec}) : null), h("span",{class:"fbscore",text: g.state === "pre" ? "" : String(t.score ?? "")}));
      const card = h("div",{class:"fbgame " + g.state + (isMine(g) ? " my" : ""), title: g.link ? "Open the game on ESPN" : "", onclick:e => { if (e.target.closest(".fbshare")) return; if (g.link) window.open(g.link, "_blank", "noopener"); }},
        row(g.away), row(g.home),
        h("div",{class:"fbstat"}, g.state === "in" ? h("span",{class:"fblivedot"}) : null, h("span",{text:g.detail + (g.tv && g.state !== "post" ? " · " + g.tv : "")}),
          h("button",{class:"fbshare", title:"Share to chat", onclick:() => fbShare(fbGameText(g))}, "📣")));
      return card;
    })));
    return wrap;
  }
  const teamRe = mine ? new RegExp("\\b(" + mine + "|" + (NFL_TEAMS[mine] || mine) + ")\\b", "i") : null;
  const list = fb.tab === "moves" ? fb.news.filter(n => FB_MOVES.test(n.title + " " + n.desc)) : fb.tab === "mine" ? fb.news.filter(n => teamRe.test(n.title + " " + n.desc)) : fb.news;
  if (!list.length){ body.append(h("p",{class:"note",text: fb.tab === "moves" ? "No trades or roster moves in the latest news. Check All news." : fb.tab === "mine" ? "No " + (NFL_TEAMS[mine] || mine) + " news in the latest headlines." : "No news right now."})); return wrap; }
  body.append(h("div",{class:"fbnews"}, list.slice(0, 20).map(n => h("div",{class:"fbitem"},
    n.img ? h("img",{class:"fbimg", src:n.img, alt:"", referrerpolicy:"no-referrer", loading:"lazy"}) : null,
    h("div",{class:"fbtxt"}, h("b",{text:n.title}), n.desc ? h("div",{class:"fbdesc",text:n.desc}) : null,
      h("div",{class:"fbmeta"}, h("span",{text:fbAgo(n.at)}), n.link ? h("a",{href:n.link, target:"_blank", rel:"noopener noreferrer", text:"Read on ESPN ↗"}) : null,
      h("button",{class:"fbshare", title:"Share to chat", onclick:() => fbShare("📰 " + n.title + (n.link ? " " + n.link : ""))}, "📣 Share")))))));
  return wrap;
}
// Keep scores fresh while a football room is open.
setInterval(() => { if (S.kind === "room" && isFootballRoom(curRoom()) && !document.hidden) loadFootball(false); }, 30 * 1000);
// "Share": put it in the message box so they can add a comment and press Enter.
function fbShare(text){ const inp = document.querySelector("#composer textarea, #msg-input, .composer textarea"); if (!inp){ toast("Can't share here"); return; }
  inp.value = text + (inp.value ? " " + inp.value : ""); inp.dispatchEvent(new Event("input", {bubbles:true})); inp.focus(); toast("Added to your message. Press Enter to send"); }
function fbGameText(g){ const sc = t => t.abbr + (g.state === "pre" ? "" : " " + (t.score ?? ""));
  return "🏈 " + sc(g.away) + " @ " + sc(g.home) + " · " + (g.state === "in" ? "LIVE " : "") + g.detail + (g.link ? " " + g.link : ""); }
function fbTeamPicker(){
  modal((m, close) => m.append(h("h3",{text:"⭐ Pick your team"}),
    h("p",{class:"note",text:"Your team's game shows first and gets a gold border, and you get a My team news tab."}),
    h("div",{class:"fbpick"}, Object.entries(NFL_TEAMS).sort((a, b) => a[1].localeCompare(b[1])).map(([ab, nm]) => h("button",{class:"fbpickb" + (myTeam() === ab ? " on" : ""), onclick:() => { prefs.fbTeam = ab; savePrefs(); close(); S.fb.tab = "scores"; need("msgs"); }}, h("b",{text:ab}), " " + nm))),
    h("div",{class:"row",style:{justifyContent:"flex-end",gap:"8px",marginTop:"10px"}},
      myTeam() ? h("button",{class:"btn ghost",onclick:() => { prefs.fbTeam = ""; savePrefs(); close(); need("msgs"); }},"No team") : null,
      h("button",{class:"btn",onclick:close},"Done"))));
}
