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
S.fb = {news:[], games:[], at:0, loading:false, err:"", tab:"scores"};
async function loadFootball(force){
  const fb = S.fb;
  if (fb.loading || (!force && Date.now() - fb.at < 5 * 60 * 1000)) return;
  fb.loading = true; fb.err = ""; if (force) need("msgs");
  const getJson = async u => { const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };
  const [sc, nw] = await Promise.allSettled([getJson(FB_SCORES), getJson(FB_NEWS)]);
  if (sc.status === "fulfilled"){
    fb.games = (sc.value.events || []).map(ev => { const c = (ev.competitions || [])[0] || {}, st = (ev.status && ev.status.type) || {};
      const team = side => { const t = (c.competitors || []).find(x => x.homeAway === side) || {}; const tm = t.team || {};
        return {abbr:tm.abbreviation || "?", name:tm.shortDisplayName || tm.displayName || "", logo:fbSafeUrl(tm.logo), score:t.score, win:!!t.winner}; };
      return {away:team("away"), home:team("home"), state:st.state || "pre", detail:st.shortDetail || "", when:ev.date ? Date.parse(ev.date) : 0}; });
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
  const tabs = [["scores", "🏟️ Scores"], ["moves", "🔁 Trades & moves"], ["news", "📰 All news"]];
  const head = h("div",{class:"fbhead"},
    h("b",{class:"fbtitle",text:"🏈 NFL"}),
    collapsed ? null : h("div",{class:"fbtabs"}, tabs.map(([k, label]) => h("button",{class:"fbtab" + (fb.tab === k ? " on" : ""), onclick:() => { fb.tab = k; need("msgs"); }}, label))),
    h("span",{class:"fbupd",text: fb.loading ? "Updating…" : fb.at ? "Updated " + fbAgo(fb.at) : ""}),
    collapsed ? null : h("button",{class:"fbbtn", title:"Refresh", onclick:() => loadFootball(true)}, "↻"),
    h("button",{class:"fbbtn", title: collapsed ? "Show" : "Hide", onclick:() => { prefs.fbCollapsed = !collapsed; savePrefs(); need("msgs"); }}, collapsed ? "▾" : "▴"));
  const wrap = h("div",{class:"fbwrap"}, head);
  if (collapsed) return wrap;
  const body = h("div",{class:"fbbody"}); wrap.append(body);
  if (fb.err){ body.append(h("p",{class:"note",text:fb.err})); return wrap; }
  if (!fb.at && fb.loading){ body.append(h("p",{class:"note",text:"Loading from ESPN…"})); return wrap; }
  if (fb.tab === "scores"){
    if (!fb.games.length){ body.append(h("p",{class:"note",text:"No NFL games this week right now."})); return wrap; }
    const order = {in:0, pre:1, post:2};
    const games = fb.games.slice().sort((a, b) => (order[a.state] - order[b.state]) || (a.when - b.when));
    body.append(h("div",{class:"fbgames"}, games.map(g => {
      const row = t => h("div",{class:"fbteam" + (t.win ? " win" : "")}, t.logo ? h("img",{src:t.logo, alt:"", referrerpolicy:"no-referrer", loading:"lazy"}) : h("span",{class:"fbnologo"}),
        h("span",{class:"fbabbr",text:t.abbr}), h("span",{class:"fbscore",text: g.state === "pre" ? "" : String(t.score ?? "")}));
      return h("div",{class:"fbgame " + g.state}, row(g.away), row(g.home), h("div",{class:"fbstat",text: g.state === "in" ? "🔴 " + g.detail : g.detail}));
    })));
    return wrap;
  }
  const list = fb.tab === "moves" ? fb.news.filter(n => FB_MOVES.test(n.title + " " + n.desc)) : fb.news;
  if (!list.length){ body.append(h("p",{class:"note",text: fb.tab === "moves" ? "No trades or roster moves in the latest news. Check All news." : "No news right now."})); return wrap; }
  body.append(h("div",{class:"fbnews"}, list.slice(0, 20).map(n => h("div",{class:"fbitem"},
    n.img ? h("img",{class:"fbimg", src:n.img, alt:"", referrerpolicy:"no-referrer", loading:"lazy"}) : null,
    h("div",{class:"fbtxt"}, h("b",{text:n.title}), n.desc ? h("div",{class:"fbdesc",text:n.desc}) : null,
      h("div",{class:"fbmeta"}, h("span",{text:fbAgo(n.at)}), n.link ? h("a",{href:n.link, target:"_blank", rel:"noopener noreferrer", text:"Read on ESPN ↗"}) : null))))));
  return wrap;
}
// Keep scores fresh while a football room is open.
setInterval(() => { if (S.kind === "room" && isFootballRoom(curRoom()) && !document.hidden) loadFootball(false); }, 60 * 1000);
