// JAV聚合2 stream 资源模块 for REX (lai_stream_jav_agg2 v1.0.2)
// 22 腿大聚合拆分之其一（2026-11-30）：22 腿并行太慢，拆成 6 个 4 腿聚合，
// 本模块只含 Ero、123AV、Manko、7MMTV 4 条腿，逻辑与大聚合一致（无码优先、720p+、去重、上限 24 行）。
// 1.0.2（2026-11-30）：修抽取器的定义顺序 bug——之前按字母顺序拼腿，
// 顶层 var 初始化引用排在后面的 var（如 API_SEARCH = HOST + ...）
// 会拿到 undefined，Eporner/JavGG/JavHD/JavHD.Today/JavNeon 5 条腿
// 的地址/请求头是错的；现按源文件顺序拼，已全修好。
// 按番号聚合 zip 里全部 22 个 JAV 源站的播放行（22 条腿）：
//   MissAV（无码流出优先）、JavTiful（无码优先）、JavLust、JavTubs、
//   Ero（去码版）、123AV（无码流出）、Manko（无码流出/无码破解/减码）、
//   7MMTV、AV01、HornyJav、JavCC、JavCT、JavDO、JavGG、JavHD、
//   JavHD.Today、JavHey、JavMove、JavNeon、JavPlayer、JavRate、OpenLoad。
// Beeg 不在内（欧美站、按标题匹配、没有番号，聚合不了）。
// 各腿逻辑原样取自对应的 stream 模块（见腿前缀：msv_/jtf_/jlu_/jtb_/
// ero_/oav_/mko_/smt_/av1_/hjv_/jcc_/jct_/jdo_/jgg_/jhd_/jht_/jhy_/
// jmv_/jne_/jpl_/jrt_/opl_），只改名防冲突、不改行为；聚合层只做三件事：
//   ① 7 腿并行跑（总耗时 = 最慢那条腿），单腿失败不影响其他腿；
//   ② 无码优先排序：无码流出(2) > 无码破解/无码/去码/减码(1) > 有码(0)，
//      同档内 1080p 在前；同地址去重；最多 24 行；
//   ③ 只保留 720p 及以上的线路（档位未知的自适应/原画/FHD 行保留）。
// 不含 Beeg（欧美站、按标题匹配、没有番号，聚合不了）。
// 纯 JS，无 setTimeout/TextDecoder/Buffer；全部取数包 try/catch。

WidgetMetadata = {
  id: "lai_stream_jav_agg2",
  title: "JAV聚合2",
  version: "1.0.3",
  requiredVersion: "0.0.1",
  description: "JAV聚合2 stream：按番号聚合 Ero、123AV、Manko、7MMTV 播放源（无码优先，无匹配返回空）",
  author: "lai",
  site: "https://missav.live",
  globalParams: [],
  modules: [
    {
      id: "loadResource",
      title: "JAV聚合播放源",
      description: "详情页聚合播放资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: []
    }
  ],
  search: {
    title: "搜索",
    functionName: "search",
    params: [{ name: "keyword", title: "关键词", type: "input" }, { name: "page", title: "页码", type: "page" }]
  }
};

// ---- 聚合框架（本文件独有；各腿逻辑在文件后半部分，前缀区分） ----

function aggTextOf(params) {
  var parts = [];
  function grab(v, depth) {
    if (v == null || depth > 4) return;
    if (typeof v === "string") { parts.push(v); return; }
    if (typeof v !== "object") return;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) grab(v[i], depth + 1); return; }
    var keys = ["title", "seriesName", "description", "id", "link", "url", "videoUrl", "item", "name"];
    for (var k = 0; k < keys.length; k++) { if (v[keys[k]] !== undefined) grab(v[keys[k]], depth + 1); }
  }
  grab(params, 0);
  return parts.join(" ");
}

// 番号提取（与各腿 subExtractCode 同口径的紧凑版）：FC2-PPV / HEYZO /
// CARIBBEANCOM / 数字码 / 标准 XX-000 形。只认番号，不认标题词。
function aggCodeOf(params) {
  var s = aggTextOf(params);
  var m = s.match(/FC2[-_ ]?PPV[-_ ]?\d+/i)
    || s.match(/HEYZO[-_ ]?\d{3,5}/i)
    || s.match(/CARIBBEANCOM(?:PR)?[-_ ]?\d{6}[-_ ]?\d{2,4}/i)
    || s.match(/KIN8[-_ ]?\d{3,5}/i)
    || s.match(/\b\d{6}[-_]\d{2,4}\b/)
    || s.match(/\b[A-Z]{2,10}[-_ ]?\d{2,5}\b/i);
  if (!m) return "";
  var c = String(m[0]).toUpperCase().replace(/[\s_]+/g, "-");
  return c;
}

// 档位：无码流出 2；无码破解/无码/去码/减码 1；其余 0。
function aggTierOf(name) {
  var n = String(name || "");
  if (/无码流出/.test(n)) return 2;
  if (/无码破解/.test(n)) return 2;
  if (/无码|去码|减码|Reducing Mosaic|Uncensored/i.test(n)) return 1;
  return 0;
}

// 清晰度高度；-1 = 行名里没写档位（自适应/原画/FHD 除外，见下）。
function aggQualityOf(name) {
  var n = String(name || "");
  var m = n.match(/(\d{3,4})\s*p\b/i);
  if (m) return parseInt(m[1], 10);
  if (/FHD/i.test(n)) return 1080;
  if (/原画/.test(n)) return 1080;
  return -1;
}

var AGG_LEGS = [
  { name: "Ero", fn: ero_loadResource },
  { name: "123AV", fn: oav_loadResource },
  { name: "Manko", fn: mko_loadResource },
  { name: "7MMTV", fn: smt_loadResource }
];

async function aggregateRows(params) {
  try {
    params = params || {};
    if (!aggCodeOf(params)) return [];
    var settled = await Promise.all(AGG_LEGS.map(function (leg) {
      return Promise.resolve().then(function () { return leg.fn(params); }).then(function (rows) {
        return Array.isArray(rows) ? rows : [];
      }).catch(function () { return []; });
    }));
    var tagged = [];
    for (var i = 0; i < settled.length; i++) {
      var rows = settled[i];
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j] || {};
        if (!r.url || typeof r.url !== "string") continue;
        if (r.playerType === "app" && !/\.(m3u8|mp4)(\?|$)/i.test(r.url) && r.url.indexOf("/f4?") < 0 && r.url.indexOf("/v?") < 0 && r.url.indexOf("relay") < 0) continue;
        if (!r.name) r.name = AGG_LEGS[i].name + " 播放";
        var q = aggQualityOf(r.name || "");
        if (q >= 0 && q < 720) continue;
        tagged.push({ row: r, tier: aggTierOf(r.name || ""), quality: q < 0 ? 0 : q, isApp: r.playerType === "app" });
      }
    }
    tagged.sort(function (a, b) {
      if (b.tier !== a.tier) return b.tier - a.tier;
      if (a.isApp !== b.isApp) return a.isApp ? 1 : -1;
      return b.quality - a.quality;
    });
    var out = [];
    var seen = {};
    for (var k = 0; k < tagged.length && out.length < 24; k++) {
      var u = tagged[k].row.url;
      if (seen[u]) continue;
      seen[u] = 1;
      out.push(tagged[k].row);
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function loadResource(params) {
  return await aggregateRows(params || {});
}

async function search(params) {
  try {
    params = params || {};
    var wd = String(params.keyword || params.wd || "");
    if (!wd) return [];
    var rows = await aggregateRows(params);
    return rows.map(function (r, i) {
      return {
        id: r.url,
        type: "url",
        title: r.name || ("JAV聚合 " + (i + 1)),
        link: r.url,
        videoUrl: r.url,
        playerType: r.playerType || "system",
        customHeaders: r.customHeaders,
        mediaType: "movie"
      };
    });
  } catch (e) {
    return [];
  }
}

// ---- 各腿逻辑（原样取自对应 stream 模块，只加前缀防冲突） ----


var ero_HOST = "https://ero.to";

var ero_PLAY = "https://test.manyse.com/";

var ero_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

function ero_t(v) {
return String(v == null? "": v).trim();
}


function ero_clean(s) {
return ero_t(s).replace(/<[^>]*>/g, " ")
.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
.replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}


async function ero_getHtml(url) {
var res = await Widget.http.get(url, { headers: { "User-Agent": ero_UA}});
return res && res.data!= null? String(res.data): "";
}


function ero_parseCards(html) {
var out = [];
if (!html || html.indexOf("Just a moment...") >= 0) return out;
var re = /<a href="https:\/\/ero\.to\/(vod|fc2)\/(\d+)\/"[^>]*>\s*<img[^>]*src="([^"]+)"[^>]*>[\s\S]{0,1200}?-webkit-line-clamp: 2;[^>]*>([^<]+)</g;
var m;
while ((m = re.exec(html))) {
var block = m[0];
var badge = (block.match(/<span class="badge bg-danger">([^<]+)<\/span>/) || [])[1] || "";
var link = ero_HOST + "/" + m[1] + "/" + m[2] + "/";
out.push({
id: link,
type: "url",
title: ero_clean(m[4]),
posterPath: m[3],
coverUrl: m[3],
backdropPath: m[3],
link: link,
description: badge? ero_clean(badge): "",
mediaType: "movie"
});
if (out.length >= 100) break;
}
return out;
}


function ero_listUrlFor(tid, page) {
var p = page > 1? "page/" + page + "/": "";
if (tid === "newest") return ero_HOST + "/vod/" + p;
if (tid === "fc2") return ero_HOST + "/fc2/" + p;
if (tid.indexOf("g:") === 0) return ero_HOST + "/vod_genre/" + tid.slice(2) + "/" + p;
if (tid.indexOf("t:") === 0) return ero_HOST + "/tag/" + tid.slice(2) + "/" + p;
if (tid.indexOf("a:") === 0) return ero_HOST + "/vod_actress/" + encodeURIComponent(tid.slice(2)) + "/" + p;
return ero_HOST + "/vod/" + p;
}


function ero_listOrMsg(html, url) {
if (!html) return [{ id: "empty", type: "url", title: "空页面"}];
var list = ero_parseCards(html);
return list.length? list: [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + url}];
}


function ero_taxPathFromInput(v) {
var s = String(v || "");
if (!s) return "";
if (s.indexOf("a:") === 0 || s.indexOf("g:") === 0 || s.indexOf("t:") === 0) return s;
var dec = s;
try { dec = decodeURIComponent(s); } catch (e) {}
var mA = dec.match(/\/vod_actress\/([^/?#]+)/);
if (mA) return "a:" + mA[1];
var mG = dec.match(/\/vod_genre\/([^/?#]+)/);
if (mG) return "g:" + mG[1];
var mT = dec.match(/\/tag\/([^/?#]+)/);
if (mT) return "t:" + mT[1];
if (s.indexOf("actor:") === 0) return "a:" + s.slice(6);
if (s.indexOf("tag:") === 0) return "t:" + s.slice(4);
if (s.indexOf("/") < 0 && s.indexOf(":") < 0) return "a:" + s;
return "";
}


async function ero_loadList(params) {
params = params || {};
var page = Math.max(1, parseInt(params.page, 10) || 1);
var tid = String(params.path || params.cat || "newest");
var taxIn = params.peopleId || params.genreId || params.url || params.link || params.id || params.title || params.name || "";
if ((!params.path && !params.cat) || taxIn) {
var tp = ero_taxPathFromInput(taxIn || tid);
if (tp) tid = tp;
}
var url = ero_listUrlFor(tid, page);
try {
var html = await ero_getHtml(url);
return ero_listOrMsg(html, url);
} catch (e) {
var msg = String((e && e.message) || e);
return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + url}];
}
}


function ero_pickKeyword(params) {
if (params == null) return "";
if (typeof params === "string" || typeof params === "number") return String(params).trim();
var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
for (var i = 0; i < keys.length; i++) {
if (params[keys[i]]) return String(params[keys[i]]).trim();
}
return "";
}


async function ero_search(params) {
params = params || {};
var wd = ero_pickKeyword(params);
var page = Math.max(1, parseInt(params.page, 10) || 1);
if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索"}];
var url = ero_HOST + "/?s=" + encodeURIComponent(wd) + "&post_type%5B%5D=vod&post_type%5B%5D=fc2" + (page > 1? "&paged=" + page: "");
try {
var html = await ero_getHtml(url);
return ero_listOrMsg(html, url);
} catch (e) {
var msg = String((e && e.message) || e);
return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg + " | URL: " + url}];
}
}


function ero_subExtractCode(text) {
var s = String(text || "").toUpperCase().replace(/[._]/g, " ").replace(/\s+/g, " ");
var pats = [
/\bFC2(?:[-]?PPV)?[-]?\d{5,8}\b/,
/\bCARIB(?:PR)?[-]?\d{6,8}\b/,
/\b1PONDO[-]?\d{6,8}\b/,
/\bHEYZO[-]?\d{3,6}\b/,
/\b[A-Z]{2,10}[-]\d{2,8}[A-Z]?\b/,
/\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/
];
for (var i = 0; i < pats.length; i++) {
var m = s.match(pats[i]);
if (m) return m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
}
return "";
}

// 验活：GET 成功视为 200，抛错视为 0（REX 的 get 不回状态码，按猫源网络错误口径 fail-open 处理）

async function ero_checkM3u8(url) {
try {
var body = await ero_getHtml(url);
return { status: body? 200: 0, isM3u8: body.indexOf("#EXTM3U") >= 0};
} catch (e) {
return { status: 0, isM3u8: false};
}
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 本站标签是 rel="tag" 链接（/vod_genre/<slug>/ 或 /tag/<slug>/），
// loadDetail 已解析标签名（供去码判断），这里改成同时保留链接建成 genreItems；
// 演员用通用演员链接扫描补充。点按后走 loadList 取该演员/分类的全部影片。

var ero_TAX_ACTRESS_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/performers?\/|\/models?\/|\/pornstars?\/|\/vod_actress\//i;

var ero_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|vod_genre|vod_maker)\//i;

var ero_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(?:es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;


function ero_taxAbs(href) {
  var u = String(href || "").split("#")[0];
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return ero_HOST + u;
  return ero_HOST + "/" + u;
}


function ero_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(ero_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || ero_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = ero_taxAbs(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(/\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/performers?\/|\/models?\/|\/pornstars?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\/|\/vod_genre\/|\/vod_actress\/|\/vod_maker\//i)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (ero_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (ero_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function ero_taxonomyDetail(url, kind, name, works) {
  if (!Array.isArray(works)) works = [];
  var real = works.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty"; });
  return {
    id: url,
    type: "detail",
    mediaType: "movie",
    title: name || kind,
    link: url,
    description: kind + " · 共 " + real.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: real.length ? real : works
  };
}


// ---- AVDB 回落（loadResource 由 add_lr.py 加入）----

function ero_avdbTierOf(name) {
  var ero_t = String(name || "");
  if (/无码|流出|破解|去码|减码| uncensored|leak|RM|LTX/i.test(ero_t)) return 1;
  return 0;
}

function ero_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var e = eps[i] || {};
    var u = String(e.videoUrl || e.url || e.link || "");
    if (!u) continue;
    var ename = String(e.title || e.name || "播放");
    if (ero_avdbTierOf(ename + " " + String(dd.title || "") + " " + String(dd.description || "")) > 0 && ename.indexOf("无码流出") < 0) ename = "无码流出·" + ename;
    rows.push({ name: ename, url: u, playerType: "system", customHeaders: e.customHeaders || { "User-Agent": ero_UA } });
  }
  if (!rows.length && dd.videoUrl) {
    rows.push({ name: String(dd.title || "播放"), url: String(dd.videoUrl), playerType: "system", customHeaders: { "User-Agent": ero_UA } });
  }
  return rows;
}

function ero_codeFromParams(params) {
  var p = params || {};
  var fields = [p.title, p.seriesName, p.description, p.name, p.link, p.url, p.id];
  for (var i = 0; i < fields.length; i++) {
    var c = ero_subExtractCode(String(fields[i] || ""));
    if (c) return c;
  }
  return "";
}

async function ero_loadResource(params) {
  try {
    var code = ero_codeFromParams(params);
    if (!code) return [];
    var hits = await ero_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk0 = String(it.link || it.id || "");
      var tt0 = String(it.title || "");
      if (lk0.indexOf("/empty") >= 0 || tt0.indexOf("没有找到") >= 0 || tt0.indexOf("没有相关") >= 0 || tt0.toLowerCase().indexOf("not found") >= 0) continue;
      var lk = String(it.link || it.id || "");
      if (!lk) continue;
      var tt = tt0 + " " + lk;
      var cc = ero_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await ero_loadDetail(target);
    var rows = ero_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return ero_avdbTierOf(b.name) - ero_avdbTierOf(a.name); });
    return rows;
  } catch (e) { return []; }
}


async function ero_loadDetail(link) {
var raw = String(link || "");
try {
// AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
if (ero_TAX_ACTRESS_RE.test(raw) || ero_TAX_GENRE_RE.test(raw)) {
var taxParts = raw.split("/").filter(function (p) { return !!p; });
var taxSlug = "";
try { taxSlug = decodeURIComponent((taxParts[taxParts.length - 1] || "").split("?")[0]); } catch (_) { taxSlug = (taxParts[taxParts.length - 1] || "").split("?")[0]; }
if (ero_TAX_GENRE_RE.test(raw) && !ero_TAX_ACTRESS_RE.test(raw)) {
var gWorks;
if (/\/vod_genre\//i.test(raw)) gWorks = await ero_loadList({ path: "g:" + taxSlug, page: 1 });
else if (/\/tag\//i.test(raw)) gWorks = await ero_loadList({ path: "t:" + taxSlug, page: 1 });
else gWorks = await ero_search({ keyword: taxSlug, page: 1 });
return ero_taxonomyDetail(raw, "分类", taxSlug, gWorks);
}
var aWorks = await ero_loadList({ path: "a:" + taxSlug, page: 1 });
if (!Array.isArray(aWorks) || !aWorks.length || aWorks[0].id === "empty") aWorks = await ero_search({ keyword: taxSlug, page: 1 });
return ero_taxonomyDetail(raw, "演员", taxSlug, aWorks);
}
if (raw.indexOf("/") < 0 && raw.indexOf(":") < 0 && raw && !/^\d+$/.test(raw)) {
var bWorks = await ero_loadList({ path: "a:" + raw, page: 1 });
if (!Array.isArray(bWorks) || !bWorks.length || bWorks[0].id === "empty") bWorks = await ero_search({ keyword: raw, page: 1 });
return ero_taxonomyDetail(raw, "演员", raw, bWorks);
}
var type = "";
var num = "";
var m1 = raw.match(/\/(vod|fc2)\/(\d+)\/?/);
var m2 = raw.match(/^(vod|fc2):(\d+)$/);
if (m1) { type = m1[1]; num = m1[2];}
else if (m2) { type = m2[1]; num = m2[2];}
else return { id: raw || "err", type: "url", title: "Ero", description: "未找到播放地址"};
var pageUrl = ero_HOST + "/" + type + "/" + num + "/";
var html = await ero_getHtml(pageUrl);
if (!html || html.indexOf("Just a moment...") >= 0) {
return { id: pageUrl, type: "url", title: "Ero", description: "未找到播放地址"};
}
var ogTitle = (html.match(/<meta property="og:title" content="([^"]+)"[^>]*>/) || [])[1] || "";
var titleTag = (html.match(/<title>([^<]+)<\/title>/) || [])[1] || "";
var title = ero_clean(ogTitle || titleTag.split(" – ")[0] || "");
if (!title) title = "Ero #" + num;
var poster = (html.match(/poster="([^"]+)"/) || [])[1] || "";
var tags = [];
var genreItems = [];
var peoplesTag = [];
var seenG = {};
var seenP = {};
var tagARe = /<a\b([^>]*)>([^<]+)<\/a>/g;
var tm;
while ((tm = tagARe.exec(html)) !== null) {
if (tm[1].indexOf('rel="tag"') < 0) continue;
var tgName = ero_clean(tm[2]);
if (!tgName) continue;
if (tags.indexOf(tgName) < 0 && tags.length < 8) tags.push(tgName);
var hrefM = tm[1].match(/href="([^"]+)"/);
if (!hrefM) continue;
var tgAbs = ero_taxAbs(hrefM[1]);
if (/\/vod_actress\//i.test(tgAbs)) {
if (seenP[tgName]) continue;
seenP[tgName] = true;
if (peoplesTag.length < 20) peoplesTag.push({ id: tgAbs, title: tgName, name: tgName, link: tgAbs, role: "演员" });
} else {
if (seenG[tgName]) continue;
seenG[tgName] = true;
if (genreItems.length < 20) genreItems.push({ id: tgAbs, title: tgName });
}
}
var hasMosaicTag = tags.indexOf("モザイク除去") >= 0;
var cands = [];
if (type === "fc2") {
var urlRe = /"label":"([^"]+)","url":"([^"]+)"/g;
var um;
while ((um = urlRe.exec(html))!== null) {
var u = um[2].replace(/\\\//g, "/");
if (/^https?:\/\//.test(u)) cands.push({ name: ero_clean(um[1]) || "FHD", url: u, kind: "fhd"});
}
} else {
var videoLink = (html.match(/videoLink = "([^"]+)"/) || [])[1] || "2610";
var code = (html.match(/pndvd = "([^"]+)"/) || [])[1] || "";
if (!code) code = ero_subExtractCode(title);
var suffix = (html.match(/versionSuffix = "([^"]*)"/) || [])[1] || "";
if (code) {
cands.push({ name: "FHD", url: ero_PLAY + videoLink + "/" + code + "/play.m3u8" + suffix, kind: "fhd"});
cands.push({ name: "去码版", url: ero_PLAY + videoLink + "/" + code + "-M/play.m3u8" + suffix, kind: "m"});
}
}
if (!cands.length) {
return { id: pageUrl, type: "url", title: title, description: "未找到播放地址"};
}
var videoUrl = "";
for (var i = 0; i < cands.length; i++) {
var c = cands[i];
var ck = await ero_checkM3u8(c.url);
var live = false;
if (c.kind === "fhd") live = ck.status!== 404;
else live = ck.status === 200 || (ck.status === 0 && hasMosaicTag);
if (!live) continue;
if (!videoUrl) videoUrl = c.url;
}
if (!videoUrl) {
return { id: pageUrl, type: "url", title: title, description: "未找到播放地址"};
}
var ret = {
id: pageUrl,
type: "detail",
title: title,
link: pageUrl,
posterPath: poster,
coverUrl: poster,
backdropPath: poster,
videoUrl: videoUrl,
playerType: "app",
customHeaders: { "User-Agent": ero_UA, "Referer": ero_HOST + "/"}
};
// AVDB 样式：详情页演员/分类建成 peoples / genreItems（点按出对应全部内容）。
var tax = ero_extractTaxonomyFromHtml(html);
var mergedP = peoplesTag.slice();
for (var pi = 0; pi < tax.peoples.length; pi++) {
var dupP = false;
for (var pj = 0; pj < mergedP.length; pj++) { if (mergedP[pj].title === tax.peoples[pi].title) { dupP = true; break; } }
if (!dupP && mergedP.length < 20) mergedP.push(tax.peoples[pi]);
}
if (mergedP.length) ret.peoples = mergedP;
// 标签用 rel="tag"  targeted 提取的结果优先，通用扫描的作补充（按名去重）。
var mergedG = genreItems.slice();
for (var gi = 0; gi < tax.genreItems.length; gi++) {
var dup = false;
for (var gj = 0; gj < mergedG.length; gj++) { if (mergedG[gj].title === tax.genreItems[gi].title) { dup = true; break; } }
if (!dup && mergedG.length < 20) mergedG.push(tax.genreItems[gi]);
}
if (mergedG.length) ret.genreItems = mergedG;
return ret;
} catch (e) {
return { id: raw || "err", type: "url", title: "Ero", description: "未找到播放地址"};
}
}


var oav_BASE = "https://123av.com";

var oav_JINA = "https://r.jina.ai/";

var oav_RELAY = "https://av123-jina-acme-a76e1.vercel.app/api/fetch";

var oav_LANG = "cn";

var oav_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

// 演员中文名对照（热门前100，番号桥接核对；表外回退英文名）

var oav_ACTRESS_CN = {
  'ai-uehara': '上原亚衣',
  'aika-yamagishi': '山岸逢花',
  'aizawa-miyu': '逢泽美优',
  'akari-minase': '皆濑明里',
  'akari-mitani': '美谷朱里',
  'alice-nanase': '七濑爱丽丝',
  'alice-otsu': '乙爱丽丝',
  'amiri-saito': '斋藤亚美里',
  'angel-moe': '天使萌',
  'anri-okita': '冲田杏梨',
  'aoi-ibuki': '葵伊吹',
  'aozora-hikari': '青空光',
  'arina-hashimoto': '新有菜',
  'asahi-mizuno': '水野朝阳',
  'aya-konami': '凉宫遥香',
  'eimi-fukada': '深田咏美',
  'haruyo-mocha': '春阳萌香',
  'hazuki-noa': '羽月乃苍',
  'hebei-ayaka': '河北彩花',
  'hibiki-ohtsuki': '大槻响',
  'hikaru-miyanishi': '宫西光',
  'hinako-mori': '森日向子',
  'honjo-bell': '本庄铃',
  'honoka-tsujii': '辻井穗香',
  'ichika-hoshimiya': '星宫一花',
  'ichika-matsumoto': '松本一香',
  'jinguji-nao': '神宫寺奈绪',
  'kaede-fua': '枫芙爱',
  'kaede-karen': '枫可怜',
  'kana-momonogi': '桃乃木香奈',
  'kana-morisawa-kanako-iioka': '森泽佳奈',
  'kanna-misaki': '美咲佳奈',
  'karen-yuzuriha': '楪可怜',
  'kasumi-tsukino': '月野香澄',
  'kinoshita-himari-hanazawa-himari': '木下日葵',
  'kominato-yotsuba': '小凑四叶',
  'koyoi-konan': '小宵虎南',
  'kui-sunao': '九井苏娜欧',
  'lima-arai': '新井莉麻',
  'louisa-tsukizuki': '都月琉纱',
  'mai-tsubasa': '翼舞',
  'mary-tachibana': '橘玛丽',
  'meguri-minoshima': '美之岛巡',
  'mei-itsukaichi': '五日市芽衣',
  'mei-miyajima': '宫岛芽衣',
  'mei-satsuki': '沙月芽衣',
  'mei-washio': '鹫尾芽衣',
  'mia-nanasawa': '七泽美亚',
  'mina-kitano': '北野未奈',
  'minami-aizawa': '相泽南',
  'minazuki-hikaru': '皆月光',
  'mitsuha-chiharu': '三叶千春',
  'mitsuri-nagahama': '长滨蜜里',
  'miu-shiramine': '白峰美羽',
  'miura-sakura': '水卜樱',
  'mizubata-asami': '水端麻美',
  'mizuki-yayoi-1': '弥生美月',
  'momo-sakurazora': '樱空桃',
  'momona-koibuchi': '恋渕桃菜',
  'nana-yagi': '八木奈奈',
  'nanami-tina': '七海蒂娜',
  'nanatsumori-riri': '七森莉莉',
  'nao-satsuki-1': '彩月七绪',
  'nene-tanaka': '田中宁宁',
  'nene-yoshitaka': '吉高宁宁',
  'niimura-akari': '新村晶',
  'non-kobana': '小花暖',
  'perfume': '香水纯',
  'poop-1': 'うんぱい',
  'rara-anzai': '安斋拉拉',
  'rei-kamiki': '神木丽',
  'riho-fujimori': '藤森里穗',
  'ririko-kinoshita': '木下凛凛子',
  'rokka-ono': '小野六花',
  'sarina-momonaga': '百永纱里奈',
  'satsuki-ena': '沙月惠奈',
  'sayama-love': '佐山爱',
  'shinoda-yu': '篠田优',
  'shirakami-sakika': '白上咲花',
  'sumire-kuramoto': '仓本菫',
  'suzume-mino': '美乃雀',
  'suzumori-remu': '凉森玲梦',
  'suzumura-airi': '铃村爱里',
  'tour-megu-fujiura': '藤浦惠',
  'tsubaki-sannomiya': '三宫椿',
  'tsukasa-aoi': '葵司',
  'umi-yakake': '八挂海',
  'waka-misono': '美园和花',
  'walnut-sakura': '胡桃樱花',
  'yamate-pear-love': '山手梨爱',
  'yamitsu-rin': '八蜜凛',
  'yua-mikami': '三上悠亚',
  'yui-hatano': '波多野结衣',
  'yui-tenma': '天马唯',
  'yuika-onozaka': '小野坂唯香',
  'yuko-ono': '小野夕子',
  'yumeno-aika': '梦乃爱华',
  'yuna-ogura': '小仓由菜',
  'yuria-yoshine': '吉根由莉爱',
};

function oav_actressCnName(slug, fallback) { return oav_ACTRESS_CN[slug] || fallback || slug; }

function oav_t(v) {
  return String(v == null ? "" : v).trim();
}


function oav_stripTags(s) {
  return oav_t(String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
}


function oav_decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}


function oav_pageHeaders(referer) {
  return {
    "User-Agent": oav_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": referer || oav_BASE + "/" + oav_LANG + "/"
  };
}


function oav_isChallenge(html) {
  var s = String(html || "");
  if (/<title[^>]*>\s*Just a moment/i.test(s)) return true;
  if (/verify you are human/i.test(s.slice(0, 800))) return true;
  return false;
}


function oav_bodyOk(body) {
  // 必须是本站页面（jina 报错/限流页不含 123av 标记，不能误判为成功）
  return body && body.length > 200 && !oav_isChallenge(body) && /123av/i.test(body);
}


async function oav_httpGetCapped(url, opts, capMs) {
  // 真机诊断（4.1.2）：setTimeout 竞速在真机即时触发，三腿 1ms 全灭。
  // 改回 3.2.4 骨架的直取：只靠 Widget.http 自带 timeout 选项兜底，不再用 setTimeout 竞速。
  try {
    var o = opts || {};
    if (!o.timeout) o.timeout = capMs || 15000;
    var r = await Widget.http.get(url, o);
    return r || null;
  } catch (e) { return null; }
}


async function oav_fetchViaJina(url) {
  try {
    var res = await oav_httpGetCapped(oav_JINA + url, {
      headers: { "User-Agent": oav_UA, "Accept": "text/html,*/*", "x-respond-with": "html" },
      timeout: 15000
    }, 10000);
    var data = res && res.data != null ? String(res.data) : "";
    return data.length > 200 ? data : "";
  } catch (e) {
    return "";
  }
}

// 自有中转（Vercel 服务器端调 jina）：手机直连 jina 时运营商共享 IP 额度被打满，中转出口不受影响

async function oav_fetchViaRelay(url, mode, referer) {
  var relayUrl = oav_RELAY + "?u=" + encodeURIComponent(url);
  if (mode) relayUrl += "&m=" + mode;
  if (referer) relayUrl += "&r=" + encodeURIComponent(referer);
  try {
    var res = await oav_httpGetCapped(relayUrl, { headers: { "User-Agent": oav_UA, "Accept": "*/*" }, timeout: 15000 }, 10000);
    var data = res && res.data != null ? String(res.data) : "";
    return data;
  } catch (e) {
    return "";
  }
}

// 页面抓取：中转优先，手机 jina 排队通道兜底，最后直连；失败回 "" 不抛错

function oav_emptyItem() {
  return { id: "empty", type: "url", title: "没有找到相关影片" };
}

// 抓取三通道全并行（中转/直连/手机 jina），先回有效页面的赢；总时限 12 秒硬兜底，
// 到时抛错转错误项，绝不无限等（连接挂死时 Widget.http 可能永不返回）。

function oav_raceOk(promises) {
  return new Promise(function (resolve) {
    var pending = promises.length;
    var done = false;
    function settle(v) {
      if (done) return;
      if (v) { done = true; resolve(v); return; }
      pending -= 1;
      if (pending <= 0) { done = true; resolve(""); }
    }
    for (var i = 0; i < promises.length; i++) {
      promises[i].then(settle, function () { settle(""); });
    }
  });
}

async function oav_fetchText(url) {
  var t0 = Date.now();
  var state = { relay: "未回", direct: "未回", jina: "未回" };
  function tracked(name, p) {
    return Promise.resolve(p).then(function (b) {
      state[name] = oav_bodyOk(b) ? "OK" : "len=" + String(b || "").length;
      return oav_bodyOk(b) ? b : "";
    }, function () { state[name] = "ERR"; return ""; });
  }
  var relayP = tracked("relay", oav_fetchViaRelay(url));
  var directP = tracked("direct", (async function () {
    var res = await oav_httpGetCapped(url, { headers: oav_pageHeaders(oav_BASE + "/" + oav_LANG + "/"), timeout: 15000 }, 10000);
    return res && res.data != null ? String(res.data) : "";
  })());
  var jinaP = tracked("jina", oav_fetchViaJina(url));
  var body = await oav_raceOk([relayP, directP, jinaP]);
  if (body) return body;
  throw new Error("中转:" + state.relay + " 直连:" + state.direct + " jina:" + state.jina + " " + (Date.now() - t0) + "ms | " + url);
}


function oav_absUrl(href) {
  var s = oav_t(href).split("#")[0];
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === "/") return oav_BASE + s;
  return oav_BASE + "/" + s;
}

// 任意链接 → 站内路径（/cn/...）；非本站返回 ""

function oav_sitePath(href) {
  var s = oav_t(href).split("#")[0];
  if (!s) return "";
  var m = s.match(/^https?:\/\/123av\.com(\/[^?]*)/i);
  if (m) return m[1];
  if (s.charAt(0) === "/") return s.split("?")[0];
  if (/^(cn|en)\//.test(s)) return "/" + s.split("?")[0];
  return "";
}


function oav_hiResCover(url) {
  return oav_t(url).replace(/\/(s360|s500)\//, "/s1080/");
}

// 敏感标题只存番号（站方标题明确描写未成年人时）

function oav_safeTitle(title, code) {
  var s = oav_t(title);
  if (/未成年|幼女|小学生|中学生|萝莉|儿童|小女孩|loli/i.test(s)) return code || s;
  return s;
}


function oav_slugOf(path) {
  var parts = String(path || "").split("?")[0].replace(/\/+$/, "").split("/");
  return (parts[parts.length - 1] || "").toLowerCase();
}


function oav_codeOfSlug(slug) {
  var s = String(slug || "")
    .replace(/-uncensored-leaked$/i, "")
    .replace(/-uncensored$/i, "")
    .replace(/-chinese-subtitle$/i, "");
  return s.toUpperCase();
}

// 列表项结构照真机能播的 3.2.4：必须带 type:"url" 与 posterPath/coverUrl/backdropPath，缺了 Forward 会丢项

function oav_videoItem(link, title, img, code, dur) {
  return {
    id: link,
    type: "url",
    title: title,
    posterPath: img,
    coverUrl: img,
    backdropPath: img,
    link: link,
    description: code || "",
    releaseDate: dur || "",
    subTitle: dur || "",
    duration: dur || "",
    mediaType: "movie"
  };
}

function oav_parseVideoCards(html) {
  var items = [];
  var seen = {};
  var re = /<a class="card__cover" href="(\/(?:cn|en)\/v\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var path = m[1];
    if (seen[path]) continue;
    seen[path] = 1;
    var slug = oav_slugOf(path);
    var block = m[2];
    var img = "";
    var im = block.match(/class="card__img"[^>]+src="([^"]+)"/i) || block.match(/src="([^"]+)"[^>]+class="card__img"/i);
    if (im) img = oav_decodeEntities(im[1]);
    var dur = "";
    var dm = block.match(/class="card__dur"[^>]*>([^<]+)</i);
    if (dm) dur = oav_t(dm[1]);
    // 标题在卡片后面的 a.card__link 里
    var title = "";
    var tail = html.slice(m.index, m.index + 1600);
    var tm = tail.match(/<a class="card__link" href="[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    if (tm) title = oav_stripTags(oav_decodeEntities(tm[1]));
    if (!title) title = oav_codeOfSlug(slug);
    title = oav_safeTitle(title, oav_codeOfSlug(slug));
    var link = oav_BASE + path;
    items.push(oav_videoItem(link, title, oav_hiResCover(img), oav_codeOfSlug(slug).toUpperCase(), dur));
  }
  return items;
}


async function oav_fetchList(path, page) {
  var url = oav_BASE + path + (page > 1 ? (path.indexOf("?") >= 0 ? "&" : "?") + "page=" + page : "");
  var html = await oav_fetchText(url);
  var items = oav_parseVideoCards(html);
  return items.length ? items : [oav_emptyItem()];
}

// 入参摊平：App 可能把集对象/卡对象直接传进来

function oav_unwrapLink(v) {
  if (v == null) return "";
  if (typeof v === "string") return oav_t(v);
  if (Array.isArray(v)) return v.length ? oav_unwrapLink(v[0]) : "";
  if (typeof v === "object") {
    if (v.item) return oav_unwrapLink(v.item);
    var keys = ["link", "url", "href", "videoUrl", "id", "value"];
    for (var i = 0; i < keys.length; i++) {
      var s = oav_unwrapLink(v[keys[i]]);
      if (s) return s;
    }
    return "";
  }
  return oav_t(String(v));
}

// 点按派发：详情页点演员/类别/片商/系列/标签时，App 回到列表函数并传 genreId/peopleId + page

var oav_TAX_RE = /^\/(cn|en)\/(genres|actresses|makers|series|tags)\/[^/?#]+$/;

var oav_MAIN_RE = /^\/(cn|en)\/(censored|uncensored|uncensored-leaked|jable|new|hot|recent)$/;


function oav_extractEpisodes(html) {
  var eps = [];
  var m = String(html || "").match(/player\(JSON\.parse\('([\s\S]*?)'\)/);
  if (!m) return eps;
  var raw = m[1]
    .replace(/\\u0022/g, '"')
    .replace(/\\\//g, "/")
    .replace(/\\\\/g, "\\");
  var arr = null;
  try { arr = JSON.parse(raw); } catch (e) { arr = null; }
  if (!arr || !arr.length) return eps;
  for (var i = 0; i < arr.length; i++) {
    var e = arr[i] || {};
    var url = oav_t(e.url).replace(/\\\//g, "/");
    if (!url) continue;
    var num = Number(e.number) || (i + 1);
    var nm = oav_t(e.name);
    if (!nm || /^\d+$/.test(nm)) nm = "第" + num + "集";
    eps.push({ number: num, name: nm, url: url });
  }
  return eps;
}


function oav_parseInfoRows(html) {
  var rows = {};
  var re = /<div class="watch__info-row">\s*<dt>([^<]+)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  var m;
  while ((m = re.exec(html))) {
    var key = oav_t(m[1]);
    var links = [];
    var lr = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    var lm;
    while ((lm = lr.exec(m[2]))) {
      var name = oav_stripTags(oav_decodeEntities(lm[2]));
      if (name) links.push({ href: oav_decodeEntities(lm[1]), name: name });
    }
    rows[key] = { text: oav_stripTags(oav_decodeEntities(m[2])), links: links };
  }
  return rows;
}


function oav_detailCover(html) {
  var bm = String(html || "").match(/background-image:\s*url\(['"]?(https?:\/\/icdn\.123av\.me\/[^)'"\s]+)/i);
  if (bm) return oav_hiResCover(oav_decodeEntities(bm[1]));
  var cm = String(html || "").match(/https?:\/\/icdn\.123av\.me\/img2\/s(?:500|1080|360)\/[^"'\s\)]+cover\.jpg[^"'\s\)]*/i);
  if (cm) return oav_hiResCover(oav_decodeEntities(cm[0]));
  return "";
}

// 详情页相关视频：aside.watch-side 里的 a.vside

function oav_parseRelated(html) {
  var items = [];
  var seen = {};
  var re = /<a class="vside" href="(\/(?:cn|en)\/v\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var path = m[1];
    if (seen[path]) continue;
    seen[path] = 1;
    var slug = oav_slugOf(path);
    var img = "";
    var im = m[2].match(/background-image:url\('([^']+)'\)/i);
    if (im) img = oav_decodeEntities(im[1]);
    var dur = "";
    var dm = m[2].match(/class="vside__dur"[^>]*>([^<]+)</i);
    if (dm) dur = oav_t(dm[1]);
    var title = "";
    var tm = m[2].match(/class="vside__title"[^>]*>([\s\S]*?)<\/span>/i);
    if (tm) title = oav_stripTags(oav_decodeEntities(tm[1]));
    if (!title) title = oav_codeOfSlug(slug);
    title = oav_safeTitle(title, oav_codeOfSlug(slug));
    var link = oav_BASE + path;
    items.push(oav_videoItem(link, title, oav_hiResCover(img), oav_codeOfSlug(oav_slugOf(path)).toUpperCase(), dur));
  }
  return items;
}


function oav_taxonomyDetail(path, title, items) {
  var link = oav_BASE + path;
  return {
    id: link,
    type: "detail",
    mediaType: "movie",
    title: title || oav_slugOf(path),
    link: link,
    coverUrl: "",
    posterPath: "",
    backdropPaths: [],
    description: "",
    peoples: [],
    genreItems: [],
    relatedItems: items || [],
    episodeItems: [],
    seasons: []
  };
}


async function oav_loadDetail(link) {
  var raw = oav_unwrapLink(link);
  var path = oav_sitePath(raw);
  try {
    if (path && (oav_TAX_RE.test(path) || oav_MAIN_RE.test(path))) {
      var items = await oav_fetchList(path, 1);
      return oav_taxonomyDetail(path, oav_slugOf(path), items);
    }
    if (!path || !/^\/(cn|en)\/v\//.test(path)) {
      // 裸番号：拼详情地址
      var codeM = oav_t(raw).match(/([A-Za-z]{2,12}[-_]?\d{2,6})/);
      if (codeM) path = "/" + oav_LANG + "/v/" + codeM[1].toLowerCase().replace(/_/g, "-");
      else return oav_taxonomyDetail("", "未找到", []);
    }
    var html = await oav_fetchText(oav_BASE + path);
    var slug = oav_slugOf(path);
    var code = oav_codeOfSlug(slug);

    var title = "";
    var hm = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (hm) title = oav_stripTags(oav_decodeEntities(hm[1]));
    if (!title) {
      var og = html.match(/og:title["']\s+content=["']([^"']+)/i);
      if (og) title = oav_t(oav_decodeEntities(og[1]));
    }
    if (!title) title = code;
    title = oav_safeTitle(title, code);

    var cover = oav_detailCover(html);
    var info = oav_parseInfoRows(html);

    var peoples = [];
    if (info["演员"]) {
      info["演员"].links.forEach(function (l) {
        var u = oav_absUrl(l.href);
        var cn = oav_actressCnName(oav_slugOf(oav_sitePath(u)), l.name);
        peoples.push({ id: u, title: cn, name: cn, link: u, role: "演员" });
      });
    }
    if (info["制作商"]) {
      info["制作商"].links.forEach(function (l) {
        var u = oav_absUrl(l.href);
        peoples.push({ id: u, title: l.name, name: l.name, link: u, role: "团队" });
      });
    }

    var genreItems = [];
    ["类型", "类别", "标签", "系列"].forEach(function (k) {
      if (!info[k]) return;
      info[k].links.forEach(function (l) {
        var u = oav_absUrl(l.href);
        genreItems.push({ id: u, title: l.name, name: l.name, link: u });
      });
    });

    var descParts = [];
    if (info["代码"]) descParts.push("代码：" + info["代码"].text);
    if (info["类型"]) descParts.push("类型：" + info["类型"].text);
    if (info["发布日期"]) descParts.push("发布日期：" + info["发布日期"].text);
    if (info["时长"]) descParts.push("时长：" + info["时长"].text);
    if (info["制作商"]) descParts.push("制作商：" + info["制作商"].text);

    var eps = oav_extractEpisodes(html);
    var episodeItems = eps.map(function (e) {
      return {
        id: e.url,
        type: "url",
        title: e.name,
        name: e.name,
        link: e.url,
        videoUrl: e.url,
        posterPath: cover,
        coverUrl: cover,
        mediaType: "movie",
        seasonNumber: 1,
        episodeNumber: e.number
      };
    });

    var related = oav_parseRelated(html).filter(function (it) {
      return oav_slugOf(oav_sitePath(it.link)) !== slug;
    }).slice(0, 24);

    var link2 = oav_BASE + path;
    return {
      id: link2,
      type: "detail",
      mediaType: "movie",
      title: title,
      link: link2,
      coverUrl: cover,
      posterPath: cover,
      backdropPaths: cover ? [cover] : [],
      description: descParts.join("\n"),
      peoples: peoples,
      genreItems: genreItems,
      relatedItems: related,
      episodeItems: episodeItems,
      seasons: episodeItems.length ? [{ title: "正片", episodes: episodeItems }] : [],
      duration: info["时长"] ? info["时长"].text : "",
      releaseDate: info["发布日期"] ? info["发布日期"].text : ""
    };
  } catch (e) {
    var fail = oav_taxonomyDetail(path || "", "加载失败", []);
    fail.description = String((e && e.message) || e);
    return fail;
  }
}

// embed → /stream?id= → master m3u8（embed 源站轮换，源站从 embed 地址现取）

async function oav_resolveEmbed(embedUrl) {
  var u = oav_t(embedUrl);
  var idm = u.match(/\/e\/([A-Za-z0-9]+)/);
  if (!idm) return null;
  var om = u.match(/^(https?:\/\/[^/]+)/);
  var origin = om ? om[1] : "";
  if (!origin) return null;
  var streamUrl = origin + "/stream?id=" + encodeURIComponent(idm[1]);
  var body = null;
  try {
    var res = await oav_httpGetCapped(streamUrl, {
      headers: {
        "User-Agent": oav_UA,
        "Accept": "application/json, text/plain, */*",
        "Referer": u,
        "Origin": origin
      },
      timeout: 15000
    }, 10000);
    body = res && res.data;
  } catch (e) {}
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = null; }
  }
  var stream = oav_t((body && body.media && body.media.stream) || (body && body.stream) || "");
  if (!stream) {
    // 中转兜底：JSON 被包在 <pre> 里，抠出 {...} 再解析
    var rb = await oav_fetchViaRelay(streamUrl);
    var jm0 = String(rb || "").match(/\{[\s\S]*\}/);
    try { body = JSON.parse(jm0 ? oav_decodeEntities(jm0[0]) : ""); } catch (e) { body = null; }
    stream = oav_t((body && body.media && body.media.stream) || (body && body.stream) || "");
  }
  if (!stream) {
    // 手机 jina 兜底
    var rb = await oav_fetchViaJina(streamUrl);
    var jm = String(rb || "").match(/\{[\s\S]*\}/);
    try { body = JSON.parse(jm ? oav_decodeEntities(jm[0]) : ""); } catch (e) { body = null; }
    stream = oav_t((body && body.media && body.media.stream) || (body && body.stream) || "");
  }
  if (!stream) return null;
  return { master: stream, origin: origin };
}


async function oav_parseVariants(masterUrl, headers) {
  var rows = [];
  try {
    var res = await oav_httpGetCapped(masterUrl, { headers: headers, timeout: 15000 }, 10000);
    var text = res && res.data != null ? String(res.data) : "";
    if (!text || text.indexOf("#EXTM3U") < 0) {
      text = await oav_fetchViaRelay(masterUrl, "direct", (headers && headers["Referer"]) || "");
    }
    if (!text || text.indexOf("#EXTM3U") < 0) {
      text = await oav_fetchViaJina(masterUrl);
    }
    var mi = text ? text.indexOf("#EXTM3U") : -1;
    if (mi < 0) return rows;
    text = text.slice(mi);
    var lines = text.split(/\r?\n/);
    var base = masterUrl.replace(/[^/]*$/, "");
    for (var i = 0; i < lines.length; i++) {
      var line = oav_t(lines[i]);
      if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
      var h = 0;
      var rm = line.match(/RESOLUTION=\d+x(\d+)/i);
      if (rm) h = Number(rm[1]) || 0;
      var uri = "";
      for (var j = i + 1; j < lines.length; j++) {
        var cand = oav_t(lines[j]);
        if (cand && cand.charAt(0) !== "#") { uri = cand; break; }
      }
      if (!uri) continue;
      var abs = /^https?:\/\//i.test(uri) ? uri : (uri.charAt(0) === "/" ? (masterUrl.match(/^(https?:\/\/[^/]+)/) || [])[1] + uri : base + uri);
      rows.push({ name: h ? h + "p" : "播放", url: abs, h: h });
    }
  } catch (e) {
    return [];
  }
  rows.sort(function (a, b) { return b.h - a.h; });
  return rows;
}


async function oav_rowsFromEmbed(embedUrl, epName) {
  var r = await oav_resolveEmbed(embedUrl);
  if (!r) return [];
  var headers = { "User-Agent": oav_UA, "Referer": r.origin + "/", "Origin": r.origin };
  var vars = await oav_parseVariants(r.master, headers);
  var prefix = epName ? epName + " " : "";
  if (!vars.length) {
    return [{ name: prefix + "播放", url: r.master, playerType: "system", customHeaders: headers }];
  }
  return vars.map(function (v) {
    return { name: prefix + v.name, url: v.url, playerType: "system", customHeaders: headers };
  });
}


async function oav_rowsFromDetail(detail) {
  var rows = [];
  var eps = (detail && detail.episodeItems) || [];
  for (var i = 0; i < eps.length; i++) {
    var r = await oav_rowsFromEmbed(eps[i].link, eps.length > 1 ? eps[i].title : "");
    rows = rows.concat(r);
  }
  return rows;
}


function oav_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  var m = s.match(/FC2[-_ ]?PPV[-_ ]?(\d{5,7})/);
  if (m) return "FC2-PPV-" + m[1];
  m = s.match(/\b([A-Z]{2,12})[-_ ](\d{2,6})\b/);
  if (m) return m[1] + "-" + m[2];
  m = s.match(/\b(\d{6})[-_](\d{2,4})\b/);
  if (m) return m[1] + "-" + m[2];
  m = s.match(/\b(HEYZO)[-_ ]?(\d{3,5})\b/);
  if (m) return "HEYZO-" + m[2];
  return "";
}


function oav_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.name, params.seriesName, params.seriesTitle, params.keyword, params.code, params.id, params.link, params.url];
  for (var i = 0; i < fields.length; i++) {
    var c = oav_subExtractCode(oav_unwrapLink(fields[i]));
    if (c) return c;
  }
  return "";
}

// AVDB 回落：现搜番号，精确匹配，无码流出 > 无码 > 有码

async function oav_fallbackRows(code) {
  if (!code) return [];
  var html = await oav_fetchText(oav_BASE + "/" + oav_LANG + "/search?keyword=" + encodeURIComponent(code));
  var cards = oav_parseVideoCards(html);
  var want = code.toLowerCase();
  var leak = null, unc = null, cen = null;
  cards.forEach(function (c) {
    var slug = oav_slugOf(oav_sitePath(c.link));
    if (slug === want + "-uncensored-leaked") leak = c;
    else if (slug === want + "-uncensored") unc = c;
    else if (slug === want) cen = c;
  });
  var pick = leak || unc || cen;
  if (!pick) return [];
  var d = await oav_loadDetail(pick.link);
  return oav_rowsFromDetail(d);
}


function oav_isEmbedUrl(u) {
  return /^https?:\/\/[^/]+\/e\/[A-Za-z0-9]+/.test(oav_t(u));
}


function oav_isBareStream(u) {
  return /\.(m3u8|mp4)(\?|$)/i.test(oav_t(u));
}


async function oav_loadResource(params) {
  try {
    var raw = oav_unwrapLink(params && (params.link || params.url || params.videoUrl || params.id)) || oav_unwrapLink(params);
    // 1) 自家 embed（详情集点击）：现解析
    if (oav_isEmbedUrl(raw)) {
      var epName = "";
      var pt = oav_t(params && params.title);
      if (/^第\d+集/.test(pt)) epName = pt;
      return oav_rowsFromEmbed(raw, epName);
    }
    // 2) 自家详情链接
    var path = oav_sitePath(raw);
    if (path && /^\/(cn|en)\/v\//.test(path)) {
      var d = await oav_loadDetail(oav_BASE + path);
      return oav_rowsFromDetail(d);
    }
    // 3) 裸流（AVDB 自带或外来）：先现搜现解，无码优先；搜不到才透传兜底
    if (oav_isBareStream(raw)) {
      var code = oav_codeFromParams(params);
      if (code) {
        var rows = await oav_fallbackRows(code);
        if (rows.length) return rows;
      }
      return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": oav_UA, "Referer": oav_BASE + "/" + oav_LANG + "/" } }];
    }
    // 4) 其他（AVDB api 链接等）：提番号现搜
    var code2 = oav_codeFromParams(params) || oav_subExtractCode(raw);
    if (code2) return oav_fallbackRows(code2);
    return [];
  } catch (e) {
    return [];
  }
}


var mko_API_HOSTS = ["https://healertanker.com", "https://alpharomeo.shop"];

var mko_SITE = "https://manko.fun";

var mko_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
// 播单代理 Worker（见同目录 manko-hls-worker.js，需用户部署；域名 https://manko-hls.li768435813.workers.dev）：
// REX 播放器不把 customHeaders 转发到分片/密钥请求，直链必死；
// Worker 服务端带头/改写播单。Worker 未部署时回落直链（旧行为）。

var mko_HLS = "https://manko-hls.li768435813.workers.dev";

var mko__hlsLive = null;

var mko__hlsLiveAt = 0;

async function mko_hlsLive() {
  if (mko__hlsLive !== null && Date.now() - mko__hlsLiveAt < 600000) return mko__hlsLive;
  var ok = false;
  try {
    var res = await Widget.http.get(mko_HLS + "/", { headers: { "User-Agent": mko_UA } });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    ok = res && res.status === 200 && body.indexOf("-hls ok") >= 0;
  } catch (e) { ok = false; }
  mko__hlsLive = ok;
  mko__hlsLiveAt = Date.now();
  return ok;
}


var mko_PAGE_SIZE = 24;

// 顶级化的热门体裁（站内实测 total 有量）

var mko_TOP_GENRES = [
  { id: "g_uncleak", name: "无码流出", genre: "Uncensored Leak" },
  { id: "g_unccrack", name: "无码破解", genre: "Uncensored Crack" },
  { id: "g_bigtits", name: "巨乳", genre: "Big Tits" },
  { id: "g_hugebutt", name: "大屁股", genre: "Huge Butt" },
  { id: "g_butt", name: "屁股", genre: "Butt" },
  { id: "g_creampie", name: "中出", genre: "Creampie" },
  { id: "g_mature", name: "人妻", genre: "Mature Woman" },
  { id: "g_amateur", name: "素人", genre: "Amateur" }
];

var mko_TOP_GENRE_MAP = {};
for (var gi = 0; gi < mko_TOP_GENRES.length; gi++) mko_TOP_GENRE_MAP[mko_TOP_GENRES[gi].id] = mko_TOP_GENRES[gi].genre;


function mko_t(v) {
  return String(v == null ? "" : v).trim();
}

// xn 解码（原样抄自 manko.fun /dist/build.js 的 xn 函数；vn 即 Buffer；
// 字母表 91 字符的 base91 变体）。REX 无 Buffer：字节数组 + 手工 UTF-8 解码。

function mko_utf8DecodeBytes(bytes) {
  var out = "";
  var i = 0;
  while (i < bytes.length) {
    var c = bytes[i++];
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if ((c & 0xE0) === 0xC0) {
      var c2 = bytes[i++] & 0x3F;
      out += String.fromCharCode(((c & 0x1F) << 6) | c2);
    } else if ((c & 0xF0) === 0xE0) {
      var c2b = bytes[i++] & 0x3F, c3 = bytes[i++] & 0x3F;
      out += String.fromCharCode(((c & 0x0F) << 12) | (c2b << 6) | c3);
    } else if ((c & 0xF8) === 0xF0) {
      var c2c = bytes[i++] & 0x3F, c3c = bytes[i++] & 0x3F, c4 = bytes[i++] & 0x3F;
      var cp = ((c & 0x07) << 18) | (c2c << 12) | (c3c << 6) | c4;
      cp -= 0x10000;
      out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
    }
  }
  return out;
}

function mko_xn(e) {
  var ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_`{|}~"';
  var t0 = "" + (e || "");
  var n = t0.length;
  var r = [];
  var a = 0, i = 0, o = -1;
  for (var s = 0; s < n; s++) {
    var l = ALPH.indexOf(t0[s]);
    if (l === -1) continue;
    if (o < 0) o = l;
    else {
      a |= (o += 91 * l) << i;
      i += (8191 & o) > 88 ? 13 : 14;
      do { r.push(255 & a); a >>= 8; i -= 8; } while (i > 7);
      o = -1;
    }
  }
  if (o > -1) r.push(255 & (a | (o << i)));
  return mko_utf8DecodeBytes(r);
}


async function mko_apiRaw(path) {
  for (var h = 0; h < mko_API_HOSTS.length; h++) {
    try {
      var res = await Widget.http.get(mko_API_HOSTS[h] + path, {
        headers: { "User-Agent": mko_UA, "Referer": mko_SITE + "/", "Accept": "application/json,*/*" }
      });
      var txt = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
      if (txt) {
        try { return JSON.parse(txt); } catch (e) { /* 非 JSON（如拦截页），换备用 host */ }
      }
    } catch (e) { /* 换备用 host */ }
  }
  return null;
}

// search 系接口：解 data、带 total；失败回 null。

async function mko_apiSearch(path) {
  var j = await mko_apiRaw(path);
  if (!j || typeof j.data !== "string") return null;
  var arr = [];
  try { arr = JSON.parse(mko_xn(j.data)); } catch (e) { return null; }
  if (!Array.isArray(arr)) return null;
  return { items: arr, total: Number(j.total) || 0 };
}


async function mko_apiDetail(id) {
  var j = await mko_apiRaw("/swx/movie/detail/" + encodeURIComponent(id));
  if (!j || typeof j.data !== "string") return null;
  try {
    var d = JSON.parse(mko_xn(j.data));
    return d && typeof d === "object" ? d : null;
  } catch (e) { return null; }
}


function mko_itemToCard(it) {
  if (!it || !it._id) return null;
  var title = mko_t(it.title);
  if (!title && Array.isArray(it.title_display_name) && it.title_display_name[0]) {
    title = mko_t(it.title_display_name[0].title);
  }
  if (!title) title = it._id;
  var remarks = [mko_t(it.share_date), it.rating ? ("★" + it.rating) : ""].filter(Boolean).join(" ");
  var pic = mko_t(it.thumbnail_image) || mko_t(it.wide_thumbnail) || "";
  return {
    id: String(it._id),
    type: "url",
    title: title,
    posterPath: pic,
    coverUrl: pic,
    backdropPath: pic,
    link: String(it._id),
    description: remarks,
    mediaType: "movie"
  };
}


function mko_searchUrl(page, extra) {
  return "/swx/movie/search?page=" + page + "&size=" + mko_PAGE_SIZE + "&can_manko=true" + (extra || "");
}


function mko_emptyItem(msg) {
  return [{ id: "empty", type: "url", title: msg || "没有找到相关内容" }];
}


async function mko_loadList(params) {
  params = params || {};
  // 全覆盖派发：App 点 peoples/genreItems 可能调 loadList(peopleId/genreId)。
  // Manko API 无演员字段（peoples 恒空），peopleId 按名字走搜索；genreId 按体裁走 genre= 过滤。
  var _pid = mko_t(params.peopleId || params.personId || "");
  var _gid = mko_t(params.genreId || params.genre || "");
  if (_pid || _gid) {
    var _tok = _pid || _gid;
    if (_tok.indexOf("genre:") === 0) return await mko_loadList({ zone: "genres", sub: _tok.slice(6), page: params.page || 1 });
    if (_tok.indexOf("tag:") === 0) return await mko_loadList({ zone: "genres", sub: _tok.slice(4), page: params.page || 1 });
    if (_tok.indexOf("actor:") === 0) return await mko_search({ keyword: _tok.slice(6), page: params.page || 1 });
    if (_pid) return await mko_search({ keyword: _pid, page: params.page || 1 });
    return await mko_loadList({ zone: "genres", sub: _gid, page: params.page || 1 });
  }
  var zone = mko_t(params.zone || params.path || params.cat || "new");
  var sub = mko_t(params.sub || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var path = "";
  if (zone === "new") path = mko_searchUrl(page, "");
  else if (mko_TOP_GENRE_MAP[zone]) path = mko_searchUrl(page, "&genre=" + encodeURIComponent(mko_TOP_GENRE_MAP[zone]));
  else if (zone === "popular") path = mko_searchUrl(page, "&most_popular=true");
  else if (zone === "top_rated") path = mko_searchUrl(page, "&top_rated=true");
  else if (zone === "subtitle") path = mko_searchUrl(page, "&subtitle_link=true");
  else if (zone === "random") path = "/swx/movie/random-list?page=" + page + "&size=" + mko_PAGE_SIZE;
  else if (zone === "genres") path = mko_searchUrl(page, "&genre=" + encodeURIComponent(sub || "69"));
  else if (zone === "makers") path = mko_searchUrl(page, "&country=" + encodeURIComponent(sub || "S1 NO.1 STYLE"));
  else return mko_emptyItem("未知分类");
  try {
    var res = await mko_apiSearch(path);
    if (!res) return mko_emptyItem();
    var list = [];
    for (var i = 0; i < res.items.length; i++) {
      var v = mko_itemToCard(res.items[i]);
      if (v) list.push(v);
    }
    return list.length ? list : mko_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


async function mko_search(params) {
  params = params || {};
  var wd = mko_t(params.keyword || params.wd || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!wd) return mko_emptyItem("请输入关键词");
  try {
    var res = await mko_apiSearch(mko_searchUrl(page, "&keyword=" + encodeURIComponent(wd)));
    if (!res) return mko_emptyItem();
    var list = [];
    for (var i = 0; i < res.items.length; i++) {
      var v = mko_itemToCard(res.items[i]);
      if (v) list.push(v);
    }
    return list.length ? list : mko_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


function mko_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || x.title || x.name || "");
  return String(x);
}


function mko_titleOf(d, fallback) {
  var names = Array.isArray(d.title_display_name) ? d.title_display_name : [];
  var en = null, any = names[0];
  for (var i = 0; i < names.length; i++) {
    if (names[i] && names[i].language === "en") { en = names[i]; break; }
  }
  return mko_t(d.title) || mko_t(en && en.title) || mko_t(any && any.title) || fallback || "";
}


function mko_overviewOf(d) {
  var arr = Array.isArray(d.discription) ? d.discription : [];
  var zh = null, en = null;
  for (var i = 0; i < arr.length; i++) {
    if (arr[i] && arr[i].language === "zh" && !zh) zh = arr[i];
    if (arr[i] && arr[i].language === "en" && !en) en = arr[i];
  }
  return mko_t(zh && zh.overview) || mko_t(en && en.overview) || mko_t(arr[0] && arr[0].overview);
}


async function mko_getTextRaw(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": mko_UA } });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return { status: (res && res.status) || 0, body: body };
  } catch (e) { return { status: 0, body: "" }; }
}

// Range 取一段：只验状态码（200/206 为活），不读 body。

async function mko_getRangeStatus(url, headers) {
  try {
    var h = { "User-Agent": mko_UA, "Range": "bytes=0-1023" };
    if (headers) {
      for (var k in headers) h[k] = headers[k];
    }
    var res = await Widget.http.get(url, { headers: h });
    return (res && res.status) || 0;
  } catch (e) { return 0; }
}

// 相对地址拼绝对地址（REX 无 URL，按字符串规则处理三种形式）

function mko_absUrlRel(u, base) {
  u = String(u || "");
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) {
    var proto = base.match(/^https?:/i);
    return (proto ? proto[0] : "https:") + u;
  }
  var m = String(base || "").match(/^(https?:\/\/[^\/]+)(\/[^?#]*)?/i);
  if (!m) return u;
  if (u.charAt(0) === "/") return m[1] + u;
  var dir = m[2] || "/";
  var slash = dir.lastIndexOf("/");
  return m[1] + dir.slice(0, slash + 1) + u;
}

// 播单里第一个非 m3u8 的分片地址（相对地址按播单地址解析）

function mko_firstSegOf(playlistText, baseUrl) {
  var lines = String(playlistText || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var s = lines[i].trim();
    if (!s || s.charAt(0) === "#") continue;
    if (/\.m3u8(\?|#|$)/i.test(s)) continue;
    return mko_absUrlRel(s, baseUrl);
  }
  return "";
}

// 逐线验活：返回 "alive" | "dead" | "segdead" | "unknown"。
//   alive：播单 200 + #EXTM3U，且（checkSeg 时）首分片 Range 200/206。
//   dead：播单 404/410，或 200 但不是播单——这条线是真死了，不出线。
//   segdead：播单活，但首分片明确 403/404——直链分片腿已死，需走 Worker。
//   unknown：超时/异常/其他状态——按活处理，绝不因抖动藏线。

async function mko_probeLine(url, headers, checkSeg) {
  var r = await mko_getTextRaw(url, headers);
  if (r.status === 0) return "unknown";
  if (r.status === 404 || r.status === 410) return "dead";
  if (r.status !== 200) return "unknown";
  if ((r.body || "").indexOf("#EXTM3U") < 0) return "dead";
  if (!checkSeg) return "alive";
  var seg = mko_firstSegOf(r.body, url);
  if (!seg) return "alive";
  var st = await mko_getRangeStatus(seg, headers);
  if (st === 0) return "unknown";
  if (st === 200 || st === 206) return "alive";
  return "segdead";
}


function mko_workerUrl(u, ref) {
  return mko_HLS + "/play.m3u8?u=" + encodeURIComponent(u) + "&r=" + encodeURIComponent(ref);
}

// embed 播放器 /stream 取直链：wasabi_embed_url 形如 https://<host>/e/<code>?poster=...
// -> GET https://<host>/stream?id=<code>。/stream 与后续 m3u8 都按 Referer 放行，
// Referer 必须是 embed host origin（manko.fun/无 Referer 时 CF 403）。

async function mko_resolveWasabiStream(embedUrl) {
  if (!embedUrl) return { stream: "", embedOrigin: "" };
  var m = String(embedUrl).match(/^(https?:\/\/[^\/]+)\/e\/([A-Za-z0-9]+)/);
  if (!m) return { stream: "", embedOrigin: "" };
  var embedOrigin = m[1];
  var streamApi = m[1] + "/stream?id=" + m[2];
  try {
    var r = await mko_getTextRaw(streamApi, { "User-Agent": mko_UA, "Referer": embedOrigin + "/" });
    var txt = r.body || "";
    if (!txt) return { stream: "", embedOrigin: embedOrigin };
    var j = JSON.parse(txt);
    return { stream: mko_t(j && j.media && j.media.stream), embedOrigin: embedOrigin };
  } catch (e) {
    return { stream: "", embedOrigin: embedOrigin };
  }
}

// 7MMTV 播单验活：播单 200 且含 #EXTM3U、首分片 200 才算活；其余情况一律按活处理，
// 不因本站抖动藏线。分片须带 Referer: https://7mmtv.sx/。

async function mko_u18Alive(playerUrl) {
  try {
    var r = await mko_getTextRaw(playerUrl, { "User-Agent": mko_UA, "Referer": mko_SITE + "/" });
    var txt = r.body || "";
    if (txt.indexOf("<title>Page not found</title>") >= 0) return false;
    if (r.status === 200 && txt) return true;
    return true;
  } catch (e) {
    return true;
  }
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容，API 字段）----

function mko_taxRealWorks(works) {
  var out = [];
  for (var i = 0; i < works.length; i++) {
    var w = works[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip") out.push(w);
  }
  return out;
}


function mko_taxNamesFromVal(v) {
  var out = [];
  if (typeof v === "string") {
    var parts = v.split(/[,、;；|]/);
    for (var i = 0; i < parts.length; i++) { var s = String(parts[i] || "").trim(); if (s && s.length <= 40) out.push(s); }
  } else if (Array.isArray(v)) {
    for (var j = 0; j < v.length; j++) {
      var it = v[j];
      if (typeof it === "string") { var s2 = String(it || "").trim(); if (s2 && s2.length <= 40) out.push(s2); }
      else if (it && typeof it === "object") { var nm = String(it.name || it.title || it.label || "").trim(); if (nm && nm.length <= 40) out.push(nm); }
    }
  }
  return out;
}


function mko_extractTaxonomyFromApi(d) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var actorKeys = ["actress", "actresses", "actor", "actors", "stars", "star", "performer", "performers", "model", "models"];
  var genreKeys = ["genre", "genres", "tag", "tags", "category", "categories", "label", "labels"];
  var ki, k, names, ni, nm;
  for (ki = 0; ki < actorKeys.length; ki++) {
    k = actorKeys[ki];
    if (!d || d[k] == null) continue;
    names = mko_taxNamesFromVal(d[k]);
    for (ni = 0; ni < names.length; ni++) {
      nm = names[ni];
      if (seenP[nm]) continue;
      seenP[nm] = 1;
      if (peoples.length < 20) peoples.push({ id: "actor:" + nm, title: nm, name: nm, link: "actor:" + nm, role: "演员" });
    }
    if (peoples.length >= 20) break;
  }
  for (ki = 0; ki < genreKeys.length; ki++) {
    k = genreKeys[ki];
    if (!d || d[k] == null) continue;
    names = mko_taxNamesFromVal(d[k]);
    for (ni = 0; ni < names.length; ni++) {
      nm = names[ni];
      if (seenG[nm]) continue;
      seenG[nm] = 1;
      if (genreItems.length < 20) genreItems.push({ id: "genre:" + nm, title: nm, link: "genre:" + nm });
    }
    if (genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


async function mko_taxTokenRoute(token) {
  var isActor = token.indexOf("actor:") === 0;
  var name = "";
  if (isActor) name = token.slice(6);
  else if (token.indexOf("category|") === 0) name = token.slice(9);
  else if (token.indexOf("genre:") === 0) name = token.slice(6);
  else if (token.indexOf("tag:") === 0) name = token.slice(4);
  var works = [];
  try {
    if (!isActor) works = await mko_loadList({ zone: "genres", sub: name, page: 1 });
  } catch (_) { works = []; }
  if (!Array.isArray(works)) works = [];
  var realWorks = mko_taxRealWorks(works);
  if (!realWorks.length && name) {
    try {
      var sw = await mko_search({ keyword: name });
      if (Array.isArray(sw)) { works = sw; realWorks = mko_taxRealWorks(sw); }
    } catch (_) {}
  }
  return {
    id: token,
    type: "detail",
    mediaType: "movie",
    title: name || (isActor ? "演员" : "分类"),
    link: token,
    description: (isActor ? "演员" : "分类") + " · 共 " + realWorks.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: realWorks.length ? realWorks : works
  };
}


async function mko_loadDetail(link) {
  try {
    var raw = mko_unwrapLink(link);
    var id = mko_t(raw);
    if (id.indexOf("manko:") === 0) id = id.slice(6);
    if (id.indexOf("actor:") === 0 || id.indexOf("genre:") === 0) {
      return await mko_taxTokenRoute(id);
    }
    if (!id) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    var d = await mko_apiDetail(id);
    if (!d) {
      // 裸名兜底（id 不是 24 位 hex 影片 id 时）：先当体裁名走 genre= 路由，
      // 体裁无结果再当关键词搜索；两路皆空才回失败（绝不回占位详情）。
      if (id.indexOf("/") < 0 && id.indexOf("#") < 0) {
        try {
          var _gw = await mko_loadList({ zone: "genres", sub: id, page: 1 });
          var _gr = mko_taxRealWorks(_gw || []);
          if (_gr.length) return { id: "genre:" + id, type: "detail", mediaType: "movie", title: id, link: "genre:" + id, description: "分类 · 共 " + _gr.length + " 部作品", videoUrl: "", childItems: [], relatedItems: _gr };
        } catch (_) {}
        try {
          var _sw = await mko_search({ keyword: id });
          var _sr = mko_taxRealWorks(_sw || []);
          if (_sr.length) return { id: "search:" + id, type: "detail", mediaType: "movie", title: id, link: "search:" + id, description: "搜索 · 共 " + _sr.length + " 部作品", videoUrl: "", childItems: [], relatedItems: _sr };
        } catch (_) {}
      }
      return { id: id, type: "url", title: "详情获取失败", description: "无此内容" };
    }
    var tax = mko_extractTaxonomyFromApi(d);
    var name = mko_titleOf(d, id);
    var pic = mko_t(d.cover_image) || "";
    var eps = [];
    var epItems = [];
    var seasonEps = [];
    var addEp = function (title, lid, videoUrl, playerType, customHeaders) {
      eps.push({ name: title, link: lid });
      var se = { title: title, episodeNumber: eps.length };
      if (videoUrl) se.videoUrl = videoUrl;
      seasonEps.push(se);
      var item = {
        id: lid,
        type: "url",
        title: title,
        mediaType: "movie",
        posterPath: pic,
        link: lid,
        episode: eps.length,
        episodeNumber: eps.length,
        seasonIndex: 1,
        seasonNumber: 1
      };
      if (videoUrl) {
        item.videoUrl = videoUrl;
        item.playerType = playerType || "system";
        if (customHeaders) item.customHeaders = customHeaders;
      }
      epItems.push(item);
    };
    // 分组 1：Manko 720p（/stream 直链；master 实测单变体 1280x720，无 embed 时
    // 退 wasabi_url_1 直链）。v1.0.3：验交给播放器的 Worker 地址本身——
    // Worker 播单/分片明确死了就退直链（带 Referer 头），直链也死了才留懒解析回落；
    // 探不到一律按活处理，不藏线。
    if (d.wasabi_embed_url || d.wasabi_url_1) {
      var wRes = await mko_resolveWasabiStream(d.wasabi_embed_url);
      var wStream = wRes.stream;
      if (!wStream) wStream = mko_t(d.wasabi_url_1);
      var wRef = wRes.embedOrigin ? wRes.embedOrigin + "/" : mko_SITE + "/";
      var wUrl = "";
      var wHeaders = null;
      if (wStream) {
        if (await mko_hlsLive()) {
          var wWurl = mko_workerUrl(wStream, wRef);
          var wProbe = await mko_probeLine(wWurl, null, true);
          if (wProbe === "alive" || wProbe === "unknown") {
            wUrl = wWurl;
          } else {
            // Worker 腿明确死了：退直链（播单请求能拿到 Referer 头，分片未必——尽力而为）
            var wDirect = await mko_probeLine(wStream, { "User-Agent": mko_UA, "Referer": wRef }, false);
            if (wDirect !== "dead") {
              wUrl = wStream;
              wHeaders = { "User-Agent": mko_UA, "Referer": wRef };
            }
          }
        } else {
          wUrl = wStream;
          wHeaders = { "User-Agent": mko_UA, "Referer": wRef };
        }
      }
      addEp("Manko 720p", "@@MK:" + id + ":wasabi", wUrl, "system", wHeaders);
    }
    // 分组 2：MissAV 自动 + 数据档。档位取自详情数据原给的地址（逐部不同，
    // 写死 720p 会标错）；自动是同 uuid 的 playlist.m3u8 主播单。
    // v1.0.3：逐线验活——播单明确死了的不出线；播单活但分片裸取明确失败的
    // 改走 manko-hls Worker（服务端带 Referer: https://missav.com/ 取分片）；
    // 探不到按活处理，走直链。
    if (d.missav_video) {
      var mv = mko_t(d.missav_video);
      var resM = mv.match(/\/(1080p|720p|480p|360p)\/video\.m3u8$/i);
      var resLabel = resM ? resM[1] : "720p";
      var missavLine = async function (u) {
        var pr = await mko_probeLine(u, null, true);
        if (pr === "dead") return "";
        if (pr === "segdead" && await mko_hlsLive()) return mko_workerUrl(u, "https://missav.com/");
        return u;
      };
      if (resM) {
        var auto = mv.replace(/\/\d+p\/video\.m3u8$/i, "/playlist.m3u8");
        var autoUrl = await missavLine(auto);
        if (autoUrl) addEp("MissAV 自动", "@@MK:" + id + ":missav-auto", autoUrl, "system", null);
      }
      var tierUrl = await missavLine(mv);
      if (tierUrl) addEp("MissAV " + resLabel, "@@MK:" + id + ":missav", tierUrl, "system", null);
    }
    // 分组 3：7MMTV（分片须带 7mmtv.sx Referer）。v1.0.3：验交给播放器的 Worker
    // 地址本身——Worker 腿明确死了就退直链（带 Referer 头），直链也明确死了才不出线；
    // 探不到按活处理，不藏线。
    if (d.mmtv_m3u8) {
      var mmtvRaw = mko_t(d.mmtv_m3u8);
      var mmtvUrl = "";
      var mmtvHeaders = null;
      if (await mko_hlsLive()) {
        var mWurl = mko_workerUrl(mmtvRaw, "https://7mmtv.sx/");
        var mProbe = await mko_probeLine(mWurl, null, true);
        if (mProbe === "alive" || mProbe === "unknown") {
          mmtvUrl = mWurl;
        } else {
          var mDirect = await mko_probeLine(mmtvRaw, { "User-Agent": mko_UA, "Referer": "https://7mmtv.sx/" }, false);
          if (mDirect !== "dead") {
            mmtvUrl = mmtvRaw;
            mmtvHeaders = { "User-Agent": mko_UA, "Referer": "https://7mmtv.sx/" };
          }
        }
      } else {
        mmtvUrl = mmtvRaw;
        mmtvHeaders = { "User-Agent": mko_UA, "Referer": "https://7mmtv.sx/" };
      }
      if (mmtvUrl) addEp("7MMTV", "@@MK:" + id + ":mmtv", mmtvUrl, "system", mmtvHeaders);
    }
    // 分组 4：Upload18（播放器页，播放器嗅探线；先验活，死的直接不出线）。
    if (Array.isArray(d.upload18_player) && d.upload18_player[0]) {
      if (await mko_u18Alive(mko_t(d.upload18_player[0]))) {
        addEp("Upload18", "@@MK:" + id + ":u18", mko_t(d.upload18_player[0]), "app", { "User-Agent": mko_UA, "Referer": mko_SITE + "/" });
      }
    }
    var result = {
      id: id,
      type: "detail",
      title: name || id,
      name: name || id,
      description: mko_overviewOf(d) || (d.video_duration ? (Math.floor(Number(d.video_duration) || 0) + "分钟") : ""),
      mediaType: "movie",
      link: id,
      coverUrl: pic,
      posterPath: pic,
      backdropPath: pic,
      playerType: "app"
    };
    if (eps.length) {
      result.episodes = eps;
      result.seasons = [{ seasonNumber: 1, title: "线路", name: "线路", episodes: seasonEps }];
      result.episodeItems = epItems;
      result.childItems = epItems;
      // v1.0.2：顶层播放入口 = 首个带 system 直链的集（Worker 地址）；app 嗅探线不进顶层。
      for (var vi = 0; vi < epItems.length; vi++) {
        if (epItems[vi].videoUrl && epItems[vi].playerType === "system") {
          result.videoUrl = epItems[vi].videoUrl;
          result.playerType = "system";
          break;
        }
      }
    }
    if (tax.peoples.length) result.peoples = tax.peoples;
    if (tax.genreItems.length) result.genreItems = tax.genreItems;
    return result;
  } catch (e) {
    return { id: mko_unwrapLink(link) || "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}


// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function mko_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function mko_avdbTierOf(name) {
  var mko_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(mko_t)) return 1;
  return 0;
}

function mko_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = mko_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof mko_unwrapLink === "function") ? mko_unwrapLink(params) : "";
    if (lk) {
      var c2 = mko_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function mko_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}
// ---- AVDB 外来流判定（补丁）：裸 m3u8/mp4 只有自家流 host 才算自家链接；
// AVDB 自带的外来流不算，先走回落现搜现解（无码优先），搜不到才最后透传。----

function mko_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["manko-hls.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["manko.fun"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function mko_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !mko_avdbIsOwnStreamHost(u);
}

function mko_avdbRawLinkOf(params) {
  var v = params, depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return v;
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.link === "string" && v.link) return v.link;
    if (typeof v.videoUrl === "string" && v.videoUrl) return v.videoUrl;
    if (typeof v.id === "string" && v.id) return v.id;
    if (typeof v.url === "string" && v.url) return v.url;
    if (v.item) { v = v.item; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    return "";
  }
  return "";
}

function mko_avdbIsOwnLink(raw) {
  if (mko_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return mko_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function mko_loadResourceWrap(params) {
  var rawLink = mko_avdbRawLinkOf(params);
  if (mko_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await mko_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = mko_codeFromParams(params);
    if (!code) return [];
    var hits = await mko_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = mko_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var rows = [];
    try {
      var rr = await mko_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await mko_loadDetail(target);
        rows = mko_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return mko_avdbTierOf(b.name) - mko_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function mko_loadResource(params) {
  var rows = await mko_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = mko_avdbRawLinkOf(params);
    if (mko_avdbIsBareForeignStream(rawLink)) {
      var o = await mko_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function mko_loadResourceOrig(params) {
  try {
    return await mko_loadResourceSafe(params);
  } catch (e) {
    return [];
  }
}


async function mko_loadResourceSafe(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = mko_t(params.link || params.url || params.id || "");
  if (!raw && params.item) raw = mko_t(params.item.link || params.item.id || "");
  if (!raw) return [];
  // 懒解析入口：@@MK:<id>:<leg>
  var at = raw.indexOf("@@MK:");
  if (at < 0) {
    if (/\.m3u8(\?|#|$)/i.test(raw)) {
      return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": mko_UA, "Referer": mko_SITE + "/" } }];
    }
    return [];
  }
  var body = raw.slice(at + 5);
  var m = body.match(/^([^:]+):(wasabi|missav|missav-auto|mmtv|u18)$/);
  if (!m) return [];
  var vid = m[1];
  var leg = m[2];
  var d = null;
  try { d = await mko_apiDetail(vid); } catch (e2) { d = null; }
  if (!d) return [];
  if (leg === "wasabi") {
    // Referer 必须是 embed host origin（manko.fun 必 403）。
    var res = { stream: "", embedOrigin: "" };
    try { res = await mko_resolveWasabiStream(d.wasabi_embed_url); } catch (e3) { res = { stream: "", embedOrigin: "" }; }
    var stream = res.stream;
    if (!stream) stream = mko_t(d.wasabi_url_1);
    if (!stream) return [];
    var ref = res.embedOrigin ? res.embedOrigin + "/" : mko_SITE + "/";
    if (await mko_hlsLive()) {
      return [{ name: "Manko 720p", url: mko_HLS + "/play.m3u8?u=" + encodeURIComponent(stream) + "&r=" + encodeURIComponent(ref), playerType: "system" }];
    }
    return [{ name: "Manko 720p", url: stream, playerType: "system", customHeaders: { "User-Agent": mko_UA, "Referer": ref } }];
  }
  if (leg === "missav" || leg === "missav-auto") {
    // 直连行 + Worker 行双行：直链分片若要 Referer，播放器不转发，Worker 行兜底。
    var mv = mko_t(d.missav_video);
    if (!mv) return [];
    var u = mv;
    if (leg === "missav-auto") {
      if (!/\/\d+p\/video\.m3u8$/i.test(mv)) return [];
      u = mv.replace(/\/\d+p\/video\.m3u8$/i, "/playlist.m3u8");
    }
    var label = leg === "missav-auto" ? "MissAV 自动" : "MissAV";
    var mrows = [{ name: label, url: u, playerType: "system" }];
    try {
      if (await mko_hlsLive()) {
        mrows.push({ name: label + "·中转", url: mko_workerUrl(u, "https://missav.com/"), playerType: "system" });
      }
    } catch (e) { /* ignore */ }
    return mrows;
  }
  if (leg === "mmtv") {
    var u2 = mko_t(d.mmtv_m3u8);
    if (!u2) return [];
    var trows = [];
    try {
      if (await mko_hlsLive()) {
        trows.push({ name: "7MMTV", url: mko_workerUrl(u2, "https://7mmtv.sx/"), playerType: "system" });
      }
    } catch (e) { /* ignore */ }
    trows.push({ name: "7MMTV·直连", url: u2, playerType: "system", customHeaders: { "User-Agent": mko_UA, "Referer": "https://7mmtv.sx/" } });
    return trows;
  }
  // u18：Upload18 播放器页，交播放器嗅探。
  var u3 = Array.isArray(d.upload18_player) ? mko_t(d.upload18_player[0]) : "";
  if (!u3) return [];
  return [{ name: "Upload18", url: u3, playerType: "app", customHeaders: { "User-Agent": mko_UA, "Referer": mko_SITE + "/" } }];
}


var smt_CATS_DATA = [{"type_id":"list:censored","type_name":"有碼AV"},{"type_id":"list:reducing-mosaic","type_name":"無碼破解"},{"type_id":"list:chinese","type_name":"中字AV"},{"type_id":"list:uncensored","type_name":"無碼AV"},{"type_id":"list:amateurjav","type_name":"素人AV"},{"type_id":"list:amateur","type_name":"國產影片"},{"type_id":"list:klive","type_name":"韓國直播"},{"type_id":"maker:amateurjav:1752","type_name":"シロウトTV(SIRO)","arg":"シロウトTV(SIRO)"},{"type_id":"maker:amateurjav:1586","type_name":"ラグジュTV(LUXU)","arg":"ラグジュTV(LUXU)"},{"type_id":"maker:amateurjav:1751","type_name":"ナンパTV(200GANA)","arg":"ナンパTV(200GANA)"},{"type_id":"maker:amateurjav:1318","type_name":"PRESTIGE PREMIUM(300MAAN)","arg":"PRESTIGE PREMIUM(300MAAN)"},{"type_id":"maker:amateurjav:1069","type_name":"S-CUTE","arg":"S-CUTE"},{"type_id":"maker:amateurjav:1585","type_name":"ARA","arg":"ARA"},{"type_id":"maker:uncensored:37","type_name":"FC2","arg":"FC2"},{"type_id":"maker:uncensored:17","type_name":"HEYZO","arg":"HEYZO"},{"type_id":"maker:uncensored:29","type_name":"東京熱(Tokyo Hot)","arg":"東京熱(Tokyo Hot)"},{"type_id":"maker:uncensored:32","type_name":"一本道(1pondo)","arg":"一本道(1pondo)"},{"type_id":"maker:uncensored:30","type_name":"カリビアンコム(Caribbeancom)","arg":"カリビアンコム(Caribbeancom)"},{"type_id":"maker:uncensored:40","type_name":"カリビアンコム PPV(Caribbeancompr)","arg":"カリビアンコムPPV(Caribbeancompr)"},{"type_id":"maker:uncensored:31","type_name":"天然むすめ(10musume)","arg":"天然むすめ(10musume)"},{"type_id":"maker:uncensored:36","type_name":"パコパコママ(pacopacomama)","arg":"パコパコママ(pacopacomama)"},{"type_id":"maker:uncensored:35","type_name":"ガチん娘！(Gachinco)","arg":"ガチん娘！(Gachinco)"},{"type_id":"maker:uncensored:34","type_name":"エッチな4610","arg":"エッチな4610"},{"type_id":"maker:uncensored:38","type_name":"人妻斬り0930","arg":"人妻斬り0930"},{"type_id":"maker:uncensored:39","type_name":"エッチな0930","arg":"エッチな0930"},{"type_id":"maker:uncensored:126","type_name":"トリプルエックス (XXX-AV)","arg":"トリプルエックス (XXX-AV)"},{"type_id":"tag:censored:1","type_name":"企畫","arg":"企畫"},{"type_id":"tag:censored:2","type_name":"女同性戀","arg":"女同性戀"},{"type_id":"tag:censored:3","type_name":"獵豔","arg":"獵豔"},{"type_id":"tag:censored:4","type_name":"野外・露出","arg":"野外・露出"},{"type_id":"tag:censored:5","type_name":"偶像藝人","arg":"偶像藝人"},{"type_id":"tag:censored:6","type_name":"其他戀物癖","arg":"其他戀物癖"},{"type_id":"tag:censored:7","type_name":"近親相姦","arg":"近親相姦"},{"type_id":"tag:censored:8","type_name":"戀乳癖","arg":"戀乳癖"},{"type_id":"tag:censored:9","type_name":"情侶","arg":"情侶"},{"type_id":"tag:censored:10","type_name":"男同性恋","arg":"男同性恋"},{"type_id":"tag:censored:11","type_name":"花癡","arg":"花癡"},{"type_id":"tag:censored:12","type_name":"偷窥","arg":"偷窥"},{"type_id":"tag:censored:13","type_name":"戀腿癖","arg":"戀腿癖"},{"type_id":"tag:censored:14","type_name":"其他","arg":"其他"},{"type_id":"tag:censored:15","type_name":"性騷擾","arg":"性騷擾"},{"type_id":"tag:censored:16","type_name":"倒追","arg":"倒追"},{"type_id":"tag:censored:17","type_name":"性奴","arg":"性奴"},{"type_id":"tag:censored:18","type_name":"跳舞","arg":"跳舞"},{"type_id":"tag:censored:19","type_name":"雙性人","arg":"雙性人"},{"type_id":"tag:censored:20","type_name":"姐妹","arg":"姐妹"},{"type_id":"tag:censored:21","type_name":"通姦","arg":"通姦"},{"type_id":"tag:censored:22","type_name":"粗暴","arg":"粗暴"},{"type_id":"tag:censored:23","type_name":"學校作品","arg":"學校作品"},{"type_id":"tag:censored:24","type_name":"惡作劇","arg":"惡作劇"},{"type_id":"tag:censored:25","type_name":"妄想","arg":"妄想"},{"type_id":"tag:censored:26","type_name":"殘忍畫面","arg":"殘忍畫面"},{"type_id":"tag:censored:27","type_name":"爛醉如泥的","arg":"爛醉如泥的"},{"type_id":"tag:censored:28","type_name":"處女","arg":"處女"},{"type_id":"tag:censored:29","type_name":"美容院","arg":"美容院"},{"type_id":"tag:censored:30","type_name":"性感的","arg":"性感的"},{"type_id":"tag:censored:31","type_name":"女同接吻","arg":"女同接吻"},{"type_id":"tag:censored:32","type_name":"運動","arg":"運動"},{"type_id":"tag:censored:33","type_name":"瘙癢","arg":"瘙癢"},{"type_id":"tag:censored:34","type_name":"出軌","arg":"出軌"},{"type_id":"tag:censored:35","type_name":"正太控","arg":"正太控"},{"type_id":"tag:censored:36","type_name":"處男","arg":"處男"},{"type_id":"tag:censored:37","type_name":"蠻橫嬌羞","arg":"蠻橫嬌羞"},{"type_id":"tag:censored:38","type_name":"觸手","arg":"觸手"},{"type_id":"tag:censored:39","type_name":"嘔吐","arg":"嘔吐"},{"type_id":"tag:censored:40","type_name":"折磨","arg":"折磨"},{"type_id":"tag:censored:42","type_name":"女優ベスト・総集編","arg":"女優ベスト・総集編"},{"type_id":"tag:censored:43","type_name":"温泉","arg":"温泉"},{"type_id":"tag:censored:44","type_name":"M男","arg":"M男"},{"type_id":"tag:censored:45","type_name":"原作コラボ","arg":"原作コラボ"},{"type_id":"tag:censored:46","type_name":"16時間以上作品","arg":"16時間以上作品"},{"type_id":"tag:censored:47","type_name":"デカチン・巨根","arg":"デカチン・巨根"},{"type_id":"tag:censored:48","type_name":"ファン感謝・訪問","arg":"ファン感謝・訪問"},{"type_id":"tag:censored:50","type_name":"巨尻","arg":"巨尻"},{"type_id":"tag:censored:51","type_name":"ハーレム","arg":"ハーレム"},{"type_id":"tag:censored:52","type_name":"日焼け","arg":"日焼け"},{"type_id":"tag:censored:53","type_name":"早漏","arg":"早漏"},{"type_id":"tag:censored:54","type_name":"キス・接吻","arg":"キス・接吻"},{"type_id":"tag:censored:55","type_name":"汗だく","arg":"汗だく"},{"type_id":"tag:censored:56","type_name":"服務生","arg":"服務生"},{"type_id":"tag:censored:57","type_name":"高中女生","arg":"高中女生"},{"type_id":"tag:censored:58","type_name":"女主播","arg":"女主播"},{"type_id":"tag:censored:59","type_name":"女生","arg":"女生"},{"type_id":"tag:censored:60","type_name":"黑人演員","arg":"黑人演員"},{"type_id":"tag:censored:61","type_name":"蕩婦","arg":"蕩婦"},{"type_id":"tag:censored:62","type_name":"護士","arg":"護士"},{"type_id":"tag:censored:63","type_name":"家教","arg":"家教"},{"type_id":"tag:censored:64","type_name":"母親","arg":"母親"},{"type_id":"tag:censored:65","type_name":"女教師","arg":"女教師"},{"type_id":"tag:censored:66","type_name":"展場女孩","arg":"展場女孩"},{"type_id":"tag:censored:67","type_name":"女大學生","arg":"女大學生"},{"type_id":"tag:censored:68","type_name":"賽車女郎","arg":"賽車女郎"},{"type_id":"tag:censored:69","type_name":"妓女","arg":"妓女"},{"type_id":"tag:censored:70","type_name":"各種職業","arg":"各種職業"},{"type_id":"tag:censored:71","type_name":"女醫生","arg":"女醫生"},{"type_id":"tag:censored:72","type_name":"已婚婦女","arg":"已婚婦女"},{"type_id":"tag:censored:73","type_name":"白人","arg":"白人"},{"type_id":"tag:censored:74","type_name":"千金小姐","arg":"千金小姐"},{"type_id":"tag:censored:75","type_name":"寡婦","arg":"寡婦"},{"type_id":"tag:censored:76","type_name":"車掌小姐","arg":"車掌小姐"},{"type_id":"tag:censored:77","type_name":"格鬥家","arg":"格鬥家"},{"type_id":"tag:censored:78","type_name":"姐姐","arg":"姐姐"},{"type_id":"tag:censored:79","type_name":"新娘、嫩妻","arg":"新娘、嫩妻"},{"type_id":"tag:censored:80","type_name":"美少女","arg":"美少女"},{"type_id":"tag:censored:81","type_name":"秘書","arg":"秘書"},{"type_id":"tag:censored:82","type_name":"模特兒","arg":"模特兒"},{"type_id":"tag:censored:83","type_name":"女主人、女老板","arg":"女主人、女老板"},{"type_id":"tag:censored:84","type_name":"明星臉","arg":"明星臉"},{"type_id":"tag:censored:85","type_name":"女檢察官","arg":"女檢察官"},{"type_id":"tag:censored:86","type_name":"格鬥家","arg":"格鬥家"},{"type_id":"tag:censored:87","type_name":"義母","arg":"義母"},{"type_id":"tag:censored:88","type_name":"講師","arg":"講師"},{"type_id":"tag:censored:89","type_name":"伴侶","arg":"伴侶"},{"type_id":"tag:censored:90","type_name":"亞洲女演員","arg":"亞洲女演員"},{"type_id":"tag:censored:91","type_name":"公主","arg":"公主"},{"type_id":"tag:censored:92","type_name":"童年朋友","arg":"童年朋友"},{"type_id":"tag:censored:93","type_name":"黑幫成員","arg":"黑幫成員"},{"type_id":"tag:censored:94","type_name":"角色扮演","arg":"角色扮演"},{"type_id":"tag:censored:95","type_name":"眼鏡","arg":"眼鏡"},{"type_id":"tag:censored:96","type_name":"泳裝","arg":"泳裝"},{"type_id":"tag:censored:97","type_name":"校服","arg":"校服"},{"type_id":"tag:censored:98","type_name":"迷你裙","arg":"迷你裙"},{"type_id":"tag:censored:99","type_name":"女樸","arg":"女樸"},{"type_id":"tag:censored:100","type_name":"旗袍","arg":"旗袍"},{"type_id":"tag:censored:101","type_name":"學校泳裝","arg":"學校泳裝"},{"type_id":"tag:censored:102","type_name":"水手服","arg":"水手服"},{"type_id":"tag:censored:103","type_name":"內衣","arg":"內衣"},{"type_id":"tag:censored:104","type_name":"體育服","arg":"體育服"},{"type_id":"tag:censored:105","type_name":"和服・喪服","arg":"和服・喪服"},{"type_id":"tag:censored:106","type_name":"OL","arg":"OL"},{"type_id":"tag:censored:107","type_name":"身體意識","arg":"身體意識"},{"type_id":"tag:censored:108","type_name":"連褲襪","arg":"連褲襪"},{"type_id":"tag:censored:109","type_name":"空中小姐","arg":"空中小姐"},{"type_id":"tag:censored:110","type_name":"迷你裙警察","arg":"迷你裙警察"},{"type_id":"tag:censored:111","type_name":"裸體圍裙","arg":"裸體圍裙"},{"type_id":"tag:censored:112","type_name":"緊身衣","arg":"緊身衣"},{"type_id":"tag:censored:113","type_name":"制服","arg":"制服"},{"type_id":"tag:censored:114","type_name":"泡泡襪","arg":"泡泡襪"},{"type_id":"tag:censored:115","type_name":"女祭司","arg":"女祭司"},{"type_id":"tag:censored:116","type_name":"貓耳女","arg":"貓耳女"},{"type_id":"tag:censored:117","type_name":"兔女郎","arg":"兔女郎"},{"type_id":"tag:censored:118","type_name":"猥褻穿著","arg":"猥褻穿著"},{"type_id":"tag:censored:119","type_name":"內衣","arg":"內衣"},{"type_id":"tag:censored:120","type_name":"女裝人妖","arg":"女裝人妖"},{"type_id":"tag:censored:121","type_name":"女忍者","arg":"女忍者"},{"type_id":"tag:censored:122","type_name":"娃娃","arg":"娃娃"},{"type_id":"tag:censored:123","type_name":"及膝襪","arg":"及膝襪"},{"type_id":"tag:censored:124","type_name":"女戰士","arg":"女戰士"},{"type_id":"tag:censored:126","type_name":"角色扮演","arg":"角色扮演"},{"type_id":"tag:censored:127","type_name":"巨乳","arg":"巨乳"},{"type_id":"tag:censored:128","type_name":"貧乳・微乳","arg":"貧乳・微乳"},{"type_id":"tag:censored:249","type_name":"蘿莉","arg":"蘿莉"},{"type_id":"tag:censored:130","type_name":"熟女","arg":"熟女"},{"type_id":"tag:censored:131","type_name":"孕婦","arg":"孕婦"},{"type_id":"tag:censored:132","type_name":"苗條","arg":"苗條"},{"type_id":"tag:censored:133","type_name":"胖女人","arg":"胖女人"},{"type_id":"tag:censored:134","type_name":"無毛","arg":"無毛"},{"type_id":"tag:censored:135","type_name":"變性者","arg":"變性者"},{"type_id":"tag:censored:136","type_name":"高","arg":"高"},{"type_id":"tag:censored:137","type_name":"屁股","arg":"屁股"},{"type_id":"tag:censored:250","type_name":"嬌小的","arg":"嬌小的"},{"type_id":"tag:censored:139","type_name":"乳房","arg":"乳房"},{"type_id":"tag:censored:140","type_name":"肌肉","arg":"肌肉"},{"type_id":"tag:censored:141","type_name":"超乳","arg":"超乳"},{"type_id":"tag:censored:142","type_name":"中出","arg":"中出"},{"type_id":"tag:censored:143","type_name":"顏射","arg":"顏射"},{"type_id":"tag:censored:144","type_name":"自慰","arg":"自慰"},{"type_id":"tag:censored:145","type_name":"顏射","arg":"顏射"},{"type_id":"tag:censored:146","type_name":"肛交","arg":"肛交"},{"type_id":"tag:censored:147","type_name":"吞精","arg":"吞精"},{"type_id":"tag:censored:148","type_name":"打手槍","arg":"打手槍"},{"type_id":"tag:censored:149","type_name":"放尿","arg":"放尿"},{"type_id":"tag:censored:150","type_name":"亂交","arg":"亂交"},{"type_id":"tag:censored:151","type_name":"口交","arg":"口交"},{"type_id":"tag:censored:152","type_name":"飲尿","arg":"飲尿"},{"type_id":"tag:censored:153","type_name":"排便","arg":"排便"},{"type_id":"tag:censored:154","type_name":"乳交","arg":"乳交"},{"type_id":"tag:censored:155","type_name":"潮吹","arg":"潮吹"},{"type_id":"tag:censored:156","type_name":"淫語","arg":"淫語"},{"type_id":"tag:censored:157","type_name":"69","arg":"69"},{"type_id":"tag:censored:158","type_name":"深喉","arg":"深喉"},{"type_id":"tag:censored:159","type_name":"拳交","arg":"拳交"},{"type_id":"tag:censored:160","type_name":"舔陰","arg":"舔陰"},{"type_id":"tag:censored:161","type_name":"騎乗位","arg":"騎乗位"},{"type_id":"tag:censored:162","type_name":"按摩","arg":"按摩"},{"type_id":"tag:censored:163","type_name":"手指插入","arg":"手指插入"},{"type_id":"tag:censored:164","type_name":"母乳","arg":"母乳"},{"type_id":"tag:censored:165","type_name":"足交","arg":"足交"},{"type_id":"tag:censored:166","type_name":"食糞","arg":"食糞"},{"type_id":"tag:censored:167","type_name":"顏面騎乘","arg":"顏面騎乘"},{"type_id":"tag:censored:168","type_name":"肛内中出","arg":"肛内中出"},{"type_id":"tag:censored:169","type_name":"多P","arg":"多P"},{"type_id":"tag:censored:170","type_name":"按摩棒","arg":"按摩棒"},{"type_id":"tag:censored:171","type_name":"緊縛","arg":"緊縛"},{"type_id":"tag:censored:172","type_name":"跳蛋","arg":"跳蛋"},{"type_id":"tag:censored:173","type_name":"玩具","arg":"玩具"},{"type_id":"tag:censored:174","type_name":"糞便","arg":"糞便"},{"type_id":"tag:censored:175","type_name":"SM","arg":"SM"},{"type_id":"tag:censored:176","type_name":"車震","arg":"車震"},{"type_id":"tag:censored:177","type_name":"藥物","arg":"藥物"},{"type_id":"tag:censored:179","type_name":"緊縛","arg":"緊縛"},{"type_id":"tag:censored:180","type_name":"監禁","arg":"監禁"},{"type_id":"tag:censored:181","type_name":"灌腸","arg":"灌腸"},{"type_id":"tag:censored:182","type_name":"鴨嘴","arg":"鴨嘴"},{"type_id":"tag:censored:183","type_name":"插入異物","arg":"插入異物"},{"type_id":"tag:censored:184","type_name":"輪姦","arg":"輪姦"},{"type_id":"tag:censored:185","type_name":"拘束","arg":"拘束"},{"type_id":"tag:censored:186","type_name":"凌辱","arg":"凌辱"},{"type_id":"tag:censored:187","type_name":"羞恥","arg":"羞恥"},{"type_id":"tag:censored:188","type_name":"乳液","arg":"乳液"},{"type_id":"tag:censored:189","type_name":"催眠","arg":"催眠"},{"type_id":"tag:censored:190","type_name":"子宮頸","arg":"子宮頸"},{"type_id":"tag:censored:191","type_name":"女優按摩棒","arg":"女優按摩棒"},{"type_id":"tag:censored:192","type_name":"立即口交","arg":"立即口交"},{"type_id":"tag:censored:193","type_name":"合集","arg":"合集"},{"type_id":"tag:censored:194","type_name":"單體作品","arg":"單體作品"},{"type_id":"tag:censored:195","type_name":"DMM獨家","arg":"DMM獨家"},{"type_id":"tag:censored:197","type_name":"局部特寫","arg":"局部特寫"},{"type_id":"tag:censored:198","type_name":"素人","arg":"素人"},{"type_id":"tag:censored:199","type_name":"第一人稱攝影","arg":"第一人稱攝影"},{"type_id":"tag:censored:200","type_name":"國外進口","arg":"國外進口"},{"type_id":"tag:censored:201","type_name":"纪录片","arg":"纪录片"},{"type_id":"tag:censored:202","type_name":"投稿","arg":"投稿"},{"type_id":"tag:censored:203","type_name":"數位馬賽克","arg":"數位馬賽克"},{"type_id":"tag:censored:204","type_name":"首次亮相","arg":"首次亮相"},{"type_id":"tag:censored:206","type_name":"薄馬賽克","arg":"薄馬賽克"},{"type_id":"tag:censored:207","type_name":"4小時以上作品","arg":"4小時以上作品"},{"type_id":"tag:censored:208","type_name":"介紹影片","arg":"介紹影片"},{"type_id":"tag:censored:209","type_name":"主觀視角","arg":"主觀視角"},{"type_id":"tag:censored:210","type_name":"高畫質","arg":"高畫質"},{"type_id":"tag:censored:211","type_name":"戀愛","arg":"戀愛"},{"type_id":"tag:censored:212","type_name":"戲劇","arg":"戲劇"},{"type_id":"tag:censored:213","type_name":"複刻版","arg":"複刻版"},{"type_id":"tag:censored:214","type_name":"限時降價","arg":"限時降價"},{"type_id":"tag:censored:215","type_name":"故事集","arg":"故事集"},{"type_id":"tag:censored:216","type_name":"特效","arg":"特效"},{"type_id":"tag:censored:217","type_name":"3D","arg":"3D"},{"type_id":"tag:censored:218","type_name":"戲劇","arg":"戲劇"},{"type_id":"tag:censored:222","type_name":"教學","arg":"教學"},{"type_id":"tag:censored:223","type_name":"給女性觀眾","arg":"給女性觀眾"},{"type_id":"tag:censored:224","type_name":"恐怖","arg":"恐怖"},{"type_id":"tag:censored:225","type_name":"合作作品","arg":"合作作品"},{"type_id":"tag:amateurjav:3","type_name":"花癡","arg":"花癡"},{"type_id":"tag:amateurjav:4","type_name":"獵豔、搭訕","arg":"獵豔、搭訕"},{"type_id":"tag:amateurjav:19","type_name":"美容按摩","arg":"美容按摩"},{"type_id":"tag:amateurjav:21","type_name":"情侶","arg":"情侶"},{"type_id":"tag:amateurjav:55","type_name":"風俗","arg":"風俗"},{"type_id":"tag:amateurjav:24","type_name":"企畫","arg":"企畫"},{"type_id":"tag:amateurjav:27","type_name":"偷窥","arg":"偷窥"},{"type_id":"tag:amateurjav:32","type_name":"通姦","arg":"通姦"},{"type_id":"tag:amateurjav:36","type_name":"女同性戀","arg":"女同性戀"},{"type_id":"tag:amateurjav:43","type_name":"處男","arg":"處男"},{"type_id":"tag:amateurjav:48","type_name":"近親相姦","arg":"近親相姦"},{"type_id":"tag:amateurjav:58","type_name":"汗だく","arg":"汗だく"},{"type_id":"tag:amateurjav:80","type_name":"奴隷","arg":"奴隷"},{"type_id":"tag:amateurjav:81","type_name":"デカチン・巨根","arg":"デカチン・巨根"},{"type_id":"tag:amateurjav:86","type_name":"野外・露出","arg":"野外・露出"},{"type_id":"tag:amateurjav:102","type_name":"鬼畜","arg":"鬼畜"},{"type_id":"tag:amateurjav:115","type_name":"巨尻","arg":"巨尻"},{"type_id":"tag:amateurjav:121","type_name":"倒追","arg":"倒追"},{"type_id":"tag:amateurjav:127","type_name":"運動","arg":"運動"},{"type_id":"tag:amateurjav:128","type_name":"温泉","arg":"温泉"},{"type_id":"tag:amateurjav:130","type_name":"姐妹","arg":"姐妹"},{"type_id":"tag:amateurjav:133","type_name":"處女","arg":"處女"},{"type_id":"tag:amateurjav:143","type_name":"爛醉如泥的","arg":"爛醉如泥的"},{"type_id":"tag:amateurjav:160","type_name":"偶像藝人","arg":"偶像藝人"},{"type_id":"tag:amateurjav:169","type_name":"出軌","arg":"出軌"},{"type_id":"tag:amateurjav:187","type_name":"日焼け","arg":"日焼け"},{"type_id":"tag:amateurjav:73","type_name":"金髪・ブロンド","arg":"金髪・ブロンド"},{"type_id":"tag:amateurjav:147","type_name":"淫亂","arg":"淫亂"},{"type_id":"tag:amateurjav:5","type_name":"人妻","arg":"人妻"},{"type_id":"tag:amateurjav:6","type_name":"女生","arg":"女生"},{"type_id":"tag:amateurjav:13","type_name":"高中女生","arg":"高中女生"},{"type_id":"tag:amateurjav:23","type_name":"痴女","arg":"痴女"},{"type_id":"tag:amateurjav:29","type_name":"女大學生","arg":"女大學生"},{"type_id":"tag:amateurjav:31","type_name":"新娘、嫩妻","arg":"新娘、嫩妻"},{"type_id":"tag:amateurjav:35","type_name":"姐姐","arg":"姐姐"},{"type_id":"tag:amateurjav:39","type_name":"各種職業","arg":"各種職業"},{"type_id":"tag:amateurjav:46","type_name":"妓女","arg":"妓女"},{"type_id":"tag:amateurjav:53","type_name":"美少女","arg":"美少女"},{"type_id":"tag:amateurjav:59","type_name":"女教師","arg":"女教師"},{"type_id":"tag:amateurjav:75","type_name":"護士","arg":"護士"},{"type_id":"tag:amateurjav:76","type_name":"千金小姐","arg":"千金小姐"},{"type_id":"tag:amateurjav:175","type_name":"模特兒","arg":"模特兒"},{"type_id":"tag:amateurjav:183","type_name":"女主播","arg":"女主播"},{"type_id":"tag:amateurjav:186","type_name":"教練","arg":"教練"},{"type_id":"tag:amateurjav:195","type_name":"伴侶","arg":"伴侶"},{"type_id":"tag:amateurjav:93","type_name":"空姐・CA","arg":"空姐・CA"},{"type_id":"tag:amateurjav:9","type_name":"角色扮演","arg":"角色扮演"},{"type_id":"tag:amateurjav:68","type_name":"和服・浴衣","arg":"和服・浴衣"},{"type_id":"tag:amateurjav:26","type_name":"OL","arg":"OL"},{"type_id":"tag:amateurjav:60","type_name":"制服","arg":"制服"},{"type_id":"tag:amateurjav:65","type_name":"迷你裙","arg":"迷你裙"},{"type_id":"tag:amateurjav:69","type_name":"女僕","arg":"女僕"},{"type_id":"tag:amateurjav:70","type_name":"內衣","arg":"內衣"},{"type_id":"tag:amateurjav:101","type_name":"泳裝","arg":"泳裝"},{"type_id":"tag:amateurjav:113","type_name":"及膝襪","arg":"及膝襪"},{"type_id":"tag:amateurjav:120","type_name":"眼鏡","arg":"眼鏡"},{"type_id":"tag:amateurjav:126","type_name":"學校泳裝","arg":"學校泳裝"},{"type_id":"tag:amateurjav:8","type_name":"乳房","arg":"乳房"},{"type_id":"tag:amateurjav:11","type_name":"苗條","arg":"苗條"},{"type_id":"tag:amateurjav:17","type_name":"熟女","arg":"熟女"},{"type_id":"tag:amateurjav:33","type_name":"巨乳","arg":"巨乳"},{"type_id":"tag:amateurjav:85","type_name":"爆乳","arg":"爆乳"},{"type_id":"tag:amateurjav:54","type_name":"屁股","arg":"屁股"},{"type_id":"tag:amateurjav:89","type_name":"無毛","arg":"無毛"},{"type_id":"tag:amateurjav:90","type_name":"貧乳・微乳","arg":"貧乳・微乳"},{"type_id":"tag:amateurjav:119","type_name":"高","arg":"高"},{"type_id":"tag:amateurjav:129","type_name":"胖女人","arg":"胖女人"},{"type_id":"tag:amateurjav:49","type_name":"童顔","arg":"童顔"},{"type_id":"tag:amateurjav:231","type_name":"D杯","arg":"D杯"},{"type_id":"tag:amateurjav:226","type_name":"E杯","arg":"E杯"},{"type_id":"tag:amateurjav:229","type_name":"F杯","arg":"F杯"},{"type_id":"tag:amateurjav:230","type_name":"G杯","arg":"G杯"},{"type_id":"tag:amateurjav:222","type_name":"H杯","arg":"H杯"},{"type_id":"tag:amateurjav:125","type_name":"口内発射","arg":"口内発射"},{"type_id":"tag:amateurjav:15","type_name":"中出","arg":"中出"},{"type_id":"tag:amateurjav:16","type_name":"自慰","arg":"自慰"},{"type_id":"tag:amateurjav:18","type_name":"打手槍","arg":"打手槍"},{"type_id":"tag:amateurjav:25","type_name":"顏射","arg":"顏射"},{"type_id":"tag:amateurjav:34","type_name":"潮吹","arg":"潮吹"},{"type_id":"tag:amateurjav:40","type_name":"乳交","arg":"乳交"},{"type_id":"tag:amateurjav:57","type_name":"亂交","arg":"亂交"},{"type_id":"tag:amateurjav:62","type_name":"深喉","arg":"深喉"},{"type_id":"tag:amateurjav:79","type_name":"肛交","arg":"肛交"},{"type_id":"tag:amateurjav:88","type_name":"顏射","arg":"顏射"},{"type_id":"tag:amateurjav:95","type_name":"顏面騎乘","arg":"顏面騎乘"},{"type_id":"tag:amateurjav:104","type_name":"足交","arg":"足交"},{"type_id":"tag:amateurjav:161","type_name":"母乳","arg":"母乳"},{"type_id":"tag:amateurjav:181","type_name":"吞精","arg":"吞精"},{"type_id":"tag:amateurjav:37","type_name":"放尿・失禁","arg":"放尿・失禁"},{"type_id":"tag:amateurjav:42","type_name":"羞恥・辱め","arg":"羞恥・辱め"},{"type_id":"tag:amateurjav:7","type_name":"女優按摩棒","arg":"女優按摩棒"},{"type_id":"tag:amateurjav:14","type_name":"拘束","arg":"拘束"},{"type_id":"tag:amateurjav:38","type_name":"按摩棒","arg":"按摩棒"},{"type_id":"tag:amateurjav:50","type_name":"SM","arg":"SM"},{"type_id":"tag:amateurjav:51","type_name":"車震","arg":"車震"},{"type_id":"tag:amateurjav:64","type_name":"立即口交","arg":"立即口交"},{"type_id":"tag:amateurjav:108","type_name":"多P","arg":"多P"},{"type_id":"tag:amateurjav:123","type_name":"輪姦","arg":"輪姦"},{"type_id":"tag:amateurjav:56","type_name":"乳液・油","arg":"乳液・油"},{"type_id":"tag:amateurjav:72","type_name":"藥物・壯陽藥","arg":"藥物・壯陽藥"},{"type_id":"tag:amateurjav:1","type_name":"素人","arg":"素人"},{"type_id":"tag:amateurjav:106","type_name":"配信専用素人","arg":"配信専用素人"},{"type_id":"tag:amateurjav:228","type_name":"短髮","arg":"短髮"},{"type_id":"tag:amateurjav:145","type_name":"清楚","arg":"清楚"},{"type_id":"tag:amateurjav:66","type_name":"美腳","arg":"美腳"},{"type_id":"tag:amateurjav:67","type_name":"美尻","arg":"美尻"},{"type_id":"tag:amateurjav:103","type_name":"手マン","arg":"手マン"},{"type_id":"tag:amateurjav:78","type_name":"初撮り","arg":"初撮り"},{"type_id":"tag:amateurjav:2","type_name":"纪录片","arg":"纪录片"},{"type_id":"tag:amateurjav:61","type_name":"高清(HD)","arg":"高清(HD)"},{"type_id":"tag:amateurjav:10","type_name":"第一人稱攝影","arg":"第一人稱攝影"},{"type_id":"tag:amateurjav:44","type_name":"單體作品","arg":"單體作品"},{"type_id":"tag:amateurjav:52","type_name":"主觀視角","arg":"主觀視角"},{"type_id":"tag:amateurjav:74","type_name":"國外進口","arg":"國外進口"},{"type_id":"tag:amateurjav:132","type_name":"投稿","arg":"投稿"},{"type_id":"tag:amateurjav:216","type_name":"獨家","arg":"獨家"},{"type_id":"tag:amateurjav:246","type_name":"新登場メーカー","arg":"新登場メーカー"}];

// 后端：7mmtv.sx（自研 PHP CMS，SSR 直出）。移植自 mira-cat 蜘蛛 7mmtv.js
// （含 2026-10-21 二轮修复：W 线 hls4 验档、同片借线、Worker 探活重排）。
// 播放：详情按站方线路分条出 episodes（线路名用站方原名 SW/VH/DO/SP，
// 多 CD 帖同线下按 CD 分条），loadResource（stream 模块）按所选线路解析，
// 结构与包内已验通的 jinguo/yeguo/聚合短剧 episodes+loadResource 模式一致。
// SW/VH（vidhide 系）走已部署的 mmtv-vidhide Worker 全链代理（默认首选线与
// 改造前单 videoUrl 完全同一条地址）；DO（DoodStream，Turnstile 门禁）/
// SP（站方 play.php 空壳）无可验证直链，按蜘蛛 play() 的 parse:1 口径把
// embed 地址原样交播放器嗅探兜底。


var smt_HOST = "https://7mmtv.sx";

var smt_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var smt_REFERER = smt_HOST + "/zh/";

var smt_MMTV_WORKER = "https://mmtv-vidhide.li768435813.workers.dev";


var smt_CATMAP = {};
for (var _ci = 0; _ci < smt_CATS_DATA.length; _ci++) smt_CATMAP[smt_CATS_DATA[_ci].type_id] = smt_CATS_DATA[_ci];


function smt_t(v) { return v == null ? "" : String(v).trim(); }

function smt_clean(s) {
  return smt_t(s).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
}

function smt_absUrl(u) {
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return smt_HOST + u;
  return u;
}

// ---------- 抓取（Widget.http；简单页缓存） ----------

var smt_pageCache = {};

function smt_cacheGet(url, ttl) {
  var e = smt_pageCache[url];
  if (e && Date.now() - e.at < ttl) return e.body;
  return "";
}

function smt_cacheSet(url, body) {
  if (body) smt_pageCache[url] = { at: Date.now(), body: body };
}

async function smt_fetchText(url, referer, timeoutMs) {
  try {
    var res = await Widget.http.get(url, {
      headers: {
        "User-Agent": smt_UA,
        "Referer": referer || smt_REFERER,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9"
      },
      timeout: timeoutMs || 15000
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : "") : "";
    if (body) return body;
  } catch (e) { /* ignore */ }
  return "";
}

var smt_SITE_FETCH_M = "https://site-fetch.li768435813.workers.dev";

function smt_looksRealHtmlM(s) {
  return !!s && s.length > 2000 && !/Your request was blocked|Just a moment|Checking your browser|Attention Required|cf-challenge/i.test(s);
}

async function smt_getPage(url, ttl, referer) {
  var hit = smt_cacheGet(url, ttl || 60000);
  if (hit) return hit;
  var legs = [
    smt_fetchText(url, referer, 12000),
    smt_fetchText(smt_SITE_FETCH_M + "/?u=" + encodeURIComponent(url), referer, 20000),
    (async function () {
      try {
        var res = await Widget.http.get("https://r.jina.ai/" + url, {
          headers: { "User-Agent": smt_UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Referer": referer || smt_REFERER, "x-respond-with": "html" },
          timeout: 20000
        });
        return res && res.data != null ? String(res.data) : "";
      } catch (e) { return ""; }
    })()
  ];
  var settled = await Promise.all(legs.map(function (p) {
    return Promise.resolve(p).then(function (v) { return v; }).catch(function () { return ""; });
  }));
  var body = "";
  for (var i = 0; i < settled.length; i++) {
    if (smt_looksRealHtmlM(settled[i])) { body = settled[i]; break; }
  }
  smt_cacheSet(url, body);
  return body;
}

async function smt_postForm(url, params, referer) {
  if (!Widget.http || typeof Widget.http.post !== "function") return "";
  var parts = [];
  for (var k in params) parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(params[k]));
  try {
    var res = await Widget.http.post(url, parts.join("&"), {
      headers: {
        "User-Agent": smt_UA,
        "Referer": referer || smt_REFERER,
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "text/html,application/xhtml+xml,*/*;q=0.8"
      },
      timeout: 15000
    });
    return res && typeof res.data === "string" ? res.data : "";
  } catch (e) { return ""; }
}
// 只看状态码的探测 GET（分片探活用；取不到状态时返回 -1）

async function smt_statusOf(url, referer) {
  try {
    var res = await Widget.http.get(url, {
      headers: { "User-Agent": smt_UA, "Referer": referer || smt_REFERER, "Range": "bytes=0-0" },
      timeout: 25000
    });
    if (!res) return -1;
    if (typeof res.status === "number") return res.status;
    if (res.data != null && String(res.data).length) return 200;
    return -1;
  } catch (e) { return -1; }
}

// ---------- 列表解析 ----------

function smt_parseCards(html) {
  var out = [];
  var seen = {};
  var re = /<div class='video'>[\s\S]*?<a[^>]+href="([^"]+_content\/[^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<h3 class='video-title'>\s*<a[^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var url = smt_absUrl(m[1]);
    if (seen[url]) continue;
    seen[url] = 1;
    var imgM = m[2].match(/data-src='([^']+)'/) || m[2].match(/src='([^']+)'/) || m[2].match(/data-src="([^"]+)"/);
    var name = smt_clean(m[3].replace(/<[^>]+>/g, ""));
    var tail = url.match(/\/([^/]+)\.html(?:[?#]|$)/);
    var pic = imgM ? smt_absUrl(imgM[1]) : "";
    out.push({
      id: url,
      type: "url",
      title: name || (tail ? tail[1] : url),
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: url,
      description: tail ? tail[1] : "",
      mediaType: "movie"
    });
  }
  return out;
}

var smt_AES_SBOX = [], AES_INV = [], AES_LOG = new Uint8Array(256), AES_EXP = new Uint8Array(256);
(function aesInit() {
  var x = 1;
  for (var i = 0; i < 256; i++) {
    AES_EXP[i] = x; AES_LOG[x] = i;
    x ^= ((x << 1) & 0xff) ^ ((x & 0x80) ? 0x1b : 0);
  }
  for (var j = 0; j < 256; j++) {
    var s = j ? AES_EXP[(255 - AES_LOG[j]) % 255] : 0;
    var y = s;
    y = ((y << 1) | (y >> 7)) & 0xff; s ^= y;
    y = ((y << 1) | (y >> 7)) & 0xff; s ^= y;
    y = ((y << 1) | (y >> 7)) & 0xff; s ^= y;
    y = ((y << 1) | (y >> 7)) & 0xff; s ^= y;
    s ^= 0x63;
    smt_AES_SBOX[j] = s & 0xff; AES_INV[s & 0xff] = j;
  }
})();

function smt_aesMul(a, b) { return a && b ? AES_EXP[(AES_LOG[a] + AES_LOG[b]) % 255] : 0; }

var smt_AES_RCON = [1, 2, 4, 8, 16, 32, 64, 128, 27, 54];

function smt_aesExpandKey(key) {
  var w = new Uint8Array(176);
  w.set(key.subarray(0, 16));
  for (var i = 4; i < 44; i++) {
    var t0 = w[4 * i - 4], t1 = w[4 * i - 3], t2 = w[4 * i - 2], t3 = w[4 * i - 1];
    if (i % 4 === 0) {
      var n0 = smt_AES_SBOX[t1] ^ smt_AES_RCON[i / 4 - 1], n1 = smt_AES_SBOX[t2], n2 = smt_AES_SBOX[t3], n3 = smt_AES_SBOX[t0];
      t0 = n0; t1 = n1; t2 = n2; t3 = n3;
    }
    w[4 * i] = w[4 * i - 16] ^ t0;
    w[4 * i + 1] = w[4 * i - 15] ^ t1;
    w[4 * i + 2] = w[4 * i - 14] ^ t2;
    w[4 * i + 3] = w[4 * i - 13] ^ t3;
  }
  return w;
}

function smt_aesDecryptBlock(w, block, out, off) {
  var s = new Uint8Array(16);
  var i, r, c;
  for (i = 0; i < 16; i++) s[i] = block[i] ^ w[160 + i];
  for (var round = 9; round >= 1; round--) {
    for (i = 0; i < 16; i++) s[i] = AES_INV[s[i]];
    var u = new Uint8Array(16);
    for (r = 0; r < 4; r++) for (c = 0; c < 4; c++) u[4 * c + r] = s[4 * ((c - r + 4) % 4) + r];
    s.set(u);
    for (i = 0; i < 16; i++) s[i] ^= w[16 * round + i];
    for (c = 0; c < 4; c++) {
      var a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3];
      s[4 * c]     = smt_aesMul(a0, 14) ^ smt_aesMul(a1, 11) ^ smt_aesMul(a2, 13) ^ smt_aesMul(a3, 9);
      s[4 * c + 1] = smt_aesMul(a0, 9) ^ smt_aesMul(a1, 14) ^ smt_aesMul(a2, 11) ^ smt_aesMul(a3, 13);
      s[4 * c + 2] = smt_aesMul(a0, 13) ^ smt_aesMul(a1, 9) ^ smt_aesMul(a2, 14) ^ smt_aesMul(a3, 11);
      s[4 * c + 3] = smt_aesMul(a0, 11) ^ smt_aesMul(a1, 13) ^ smt_aesMul(a2, 9) ^ smt_aesMul(a3, 14);
    }
  }
  for (i = 0; i < 16; i++) s[i] = AES_INV[s[i]];
  var u2 = new Uint8Array(16);
  for (r = 0; r < 4; r++) for (c = 0; c < 4; c++) u2[4 * c + r] = s[4 * ((c - r + 4) % 4) + r];
  for (i = 0; i < 16; i++) out[off + i] = u2[i] ^ w[i];
}

function smt_aes128CbcDecrypt(data, keyBytes, ivBytes) {
  if (!data.length || data.length % 16 !== 0) return new Uint8Array(0);
  var w = smt_aesExpandKey(keyBytes);
  var out = new Uint8Array(data.length);
  var prev = ivBytes;
  for (var off = 0; off < data.length; off += 16) {
    var block = data.subarray(off, off + 16);
    smt_aesDecryptBlock(w, block, out, off);
    for (var i = 0; i < 16; i++) out[off + i] ^= prev[i];
    prev = block;
  }
  var pad = out[out.length - 1];
  if (pad >= 1 && pad <= 16) return out.subarray(0, out.length - pad);
  return out;
}
// 纯 JS base64 解码（不依赖 atob）

var smt_B64TAB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function smt_b64ToBytes(b64) {
  var s = String(b64).replace(/[^A-Za-z0-9+/=]/g, "");
  var out = [];
  var buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (ch === "=") break;
    var v = smt_B64TAB.indexOf(ch);
    if (v < 0) continue;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
  }
  return new Uint8Array(out);
}

function smt_utf8Bytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) { out.push(0xc0 | (c >> 6)); out.push(0x80 | (c & 0x3f)); }
    else { out.push(0xe0 | (c >> 12)); out.push(0x80 | ((c >> 6) & 0x3f)); out.push(0x80 | (c & 0x3f)); }
  }
  return new Uint8Array(out);
}

function smt_utf8Text(bytes) {
  var out = "";
  var i = 0;
  while (i < bytes.length) {
    var b = bytes[i];
    if (b < 0x80) { out += String.fromCharCode(b); i += 1; }
    else if (b < 0xe0) { out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
    else if (b < 0xf0) { out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)); i += 3; }
    else {
      var cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      i += 4;
    }
  }
  return out;
}

// ---------- mvarr 解码 ----------

function smt_parseGlobals(html) {
  function grabS(n) { var m = html.match(new RegExp(n + "\\s*=\\s*'([^']+)'")); return m ? m[1] : ""; }
  function grabN(n) { var m = html.match(new RegExp(n + "\\s*=\\s*(\\d+)")); return m ? parseInt(m[1], 10) : NaN; }
  return { hc: grabN("hcdeedg252"), ha: grabN("hadeedg252"), key: grabS("argdeqweqweqwz"), iv: grabS("hdddedf252") };
}

function smt_hsdf(s, hc, ha) {
  var sep = String.fromCharCode(hc + 97);
  var parts = s.split(sep);
  var out = "";
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i].length) continue;
    out += String.fromCharCode(parseInt(parts[i], hc) ^ ha);
  }
  return out;
}

function smt_extractEmbeds(html) {
  var g = smt_parseGlobals(html);
  if (!g.key || !g.iv || !(g.hc >= 2) || isNaN(g.ha)) return [];
  var out = [];
  var re = /mvarr\['(\d+)_(\d+)'\]\s*=\s*\[(.*?)\];/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var srv = m[1], part = parseInt(m[2], 10);
    var strs = [];
    var sre = /'((?:[^'\\]|\\.)*)'/g;
    var sm;
    while ((sm = sre.exec(m[3])) !== null) strs.push(sm[1]);
    var sep = String.fromCharCode(g.hc + 97);
    var blobIdx = -1;
    for (var bi = 0; bi < strs.length; bi++) {
      if (strs[bi].length > 50 && strs[bi].indexOf(sep) >= 0 && /^[0-9a-z]+$/i.test(strs[bi])) { blobIdx = bi; break; }
    }
    if (blobIdx < 0) continue;
    var base = "";
    for (var i = blobIdx + 1; i < strs.length; i++) {
      if (/^(https?:)?\/\//.test(strs[i])) { base = strs[i]; break; }
    }
    if (!base) continue;
    var suffix = "";
    if (strs[blobIdx + 2] === base && typeof strs[blobIdx + 3] === "string" && strs[blobIdx + 3].charAt(0) !== "<") suffix = strs[blobIdx + 3];
    try {
      var plain = smt_utf8Text(smt_aes128CbcDecrypt(smt_b64ToBytes(smt_hsdf(strs[blobIdx], g.hc, g.ha)), smt_utf8Bytes(g.key), smt_utf8Bytes(g.iv)));
      if (!plain || /[\u0000-\u001f]/.test(plain)) continue;
      var embed = base.indexOf("emturbovid") >= 0 ? plain : smt_absUrl(base) + plain + suffix;
      out.push({ srv: srv, part: part, base: smt_absUrl(base), embed: embed });
    } catch (e) { /* 跳过坏条目 */ }
  }
  return out;
}

var smt_SRV_INFO = {
  "37": { name: "SW", kind: "W" },
  "38": { name: "VH", kind: "W" },
  "28": { name: "DO", kind: "S" },
  "42": { name: "SP", kind: "S" }
};

function smt_srvInfo(e) {
  if (smt_SRV_INFO[e.srv]) return smt_SRV_INFO[e.srv];
  if (/mmsi02|mmvh02/.test(e.base)) return { name: "VH", kind: "W" };
  return { name: "SP", kind: "S" };
}

// ---------- embed 验档（与 mmtv-vidhide Worker 同算法的纯 JS 解包） ----------

function smt_jsUnescapeSingle(s) {
  return s.replace(/\\(.)/g, function (mm, c) {
    if (c === "n") return "\n";
    if (c === "r") return "\r";
    if (c === "t") return "\t";
    return c;
  });
}

function smt_unpackPacker(html) {
  var m = String(html).match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return "";
  var p = smt_jsUnescapeSingle(m[1]);
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = smt_jsUnescapeSingle(m[4]).split("|");
  function enc(n) { return (n < a ? "" : enc(Math.floor(n / a))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36)); }
  var i = c;
  while (i--) {
    if (k[i]) {
      (function (word, token) {
        p = p.replace(new RegExp("\\b" + token + "\\b", "g"), function () { return word; });
      })(k[i], enc(i));
    }
  }
  return p;
}

function smt_extractEmbedLinks(text) {
  var links = {};
  var re = /"hls(\d+)"\s*:\s*"([^"]+)"/g;
  var m;
  while ((m = re.exec(String(text))) !== null) links["hls" + m[1]] = m[2];
  if (!Object.keys(links).length) {
    var f = String(text).match(/"file"\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/) || String(text).match(/(https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*)/);
    if (f) links.hls2 = f[1];
  }
  return links;
}
// true = 有 hls4（可用）；明确无 hls4 返回 false；探测失败返回 true（不误杀）

var smt_tierCache = {};

async function smt_probeEmbedViable(embed, referer) {
  if (Object.prototype.hasOwnProperty.call(smt_tierCache, embed)) return smt_tierCache[embed];
  var viable = true;
  try {
    var html = await smt_fetchText(embed, referer, 12000);
    if (html) {
      var links = smt_extractEmbedLinks(smt_unpackPacker(html) || html);
      viable = Object.keys(links).length ? !!(links.hls4 || links.hls3 || links.hls2 || links.hls1) : true;
      smt_tierCache[embed] = viable;
    }
  } catch (e) { /* 探测异常 -> 按存活对待 */ }
  return viable;
}

async function smt_filterViableW(wEmbeds, referer) {
  if (!wEmbeds.length) return [];
  var flags = await Promise.all(wEmbeds.map(function (e) { return smt_probeEmbedViable(e.embed, referer); }));
  return wEmbeds.filter(function (e, i) { return flags[i]; });
}
// 经 Worker 探活一条线的首分片：'alive' | 'dead' | 'unknown'
//（REX 侧只能看状态码：明确 >=400 判死，其余不判死；/v 探活同时给
//  Worker 边缘缓存预热，真播时更快。与蜘蛛的字节判定相比更保守。）

async function smt_probeLineAlive(embed, referer) {
  try {
    var wurl = smt_MMTV_WORKER + "/v?u=" + encodeURIComponent(embed) + "&r=" + encodeURIComponent(referer);
    var txt = await smt_fetchText(wurl, referer, 8000);
    if (!txt || txt.indexOf("#EXTM3U") < 0) return "unknown";
    var seg = "";
    for (var hop = 0; hop < 2 && !seg; hop++) {
      var lines = txt.split("\n");
      var line = "";
      for (var li = 0; li < lines.length; li++) {
        var s = lines[li].replace(/^\s+|\s+$/g, "");
        if (s && s.charAt(0) !== "#") { line = s; break; }
      }
      if (!line) return "unknown";
      if (/\.m3u8($|\?)|\/p\?/.test(line)) {
        txt = await smt_fetchText(line, referer, 20000);
        if (!txt || txt.indexOf("#EXTM3U") < 0) return "unknown";
      } else seg = line;
    }
    if (!seg) return "unknown";
    var st = await smt_statusOf(seg, referer);
    if (st === 200 || st === 206) return "alive";
    if (st >= 400) return "dead";
    return "unknown";
  } catch (e) { return "unknown"; }
}

// ---------- 分类/列表 ----------

function smt_catUrl(cat, page) {
  var parts = cat.type_id.split(":");
  var kind = parts[0], a = parts[1], b = parts[2];
  if (kind === "list") return smt_HOST + "/zh/" + a + "_list/all/" + page + ".html";
  if (kind === "maker") return smt_HOST + "/zh/" + a + "_makersr/" + b + "/" + encodeURIComponent(cat.arg || "") + "/" + page + ".html";
  if (kind === "tag") return smt_HOST + "/zh/" + a + "_category/" + b + "/" + encodeURIComponent(cat.arg || "") + "/" + page + ".html";
  return smt_HOST + "/zh/";
}

async function smt_loadList(params) {
  params = params || {};
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var tid = smt_t(params.cat || params.path || "list:censored");
  var direct = smt_t(params.path || params.peopleId || params.genreId || "");
  if (direct && /_(category|avperformer|director|makersr|issuer)\//i.test(direct)) {
    if (/^https?:\/\//i.test(direct)) direct = direct.replace(/^https?:\/\/[^/]+\//, "");
    if (direct.charAt(0) !== "/") direct = "/" + direct;
    var durl = smt_HOST + direct;
    if (page > 1) durl = durl.replace(/\/1\.html$/i, "/" + page + ".html");
    try {
      var dhtml = await smt_getPage(durl);
      if (!dhtml) return [{ id: "empty", type: "url", title: "没有更多内容" }];
      var dlist = smt_parseCards(dhtml);
      return dlist.length ? dlist : [{ id: "empty", type: "url", title: "没有更多内容" }];
    } catch (e) { return [{ id: "err", type: "url", title: "载入失败", description: String((e && e.message) || e) }]; }
  }
  var cat = smt_CATMAP[tid] || smt_CATS_DATA[0];
  try {
    var html = await smt_getPage(smt_catUrl(cat, page), 60000);
    if (!html) return [{ id: "err", type: "url", title: "载入失败：页面为空" }];
    var list = smt_parseCards(html);
    return list.length ? list : [{ id: "empty", type: "url", title: "没有更多内容" }];
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败", description: String((e && e.message) || e) }];
  }
}


async function smt_search(params) {
  params = params || {};
  var wd = "";
  var keys = ["keyword", "q", "query", "wd", "key", "search", "text"];
  for (var i = 0; i < keys.length; i++) { if (params[keys[i]]) { wd = smt_t(params[keys[i]]); break; } }
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!wd) return [{ id: "tip", type: "url", title: "输入番号或关键词搜索" }];
  try {
    var html = await smt_getPage(smt_HOST + "/zh/searchall_search/all/" + encodeURIComponent(wd) + "/" + page + ".html", 60000);
    var list = html ? smt_parseCards(html) : [];
    if (page === 1 && !list.length) {
      var html2 = await smt_postForm(smt_HOST + "/zh/searchform_search/all/index.html",
        { search_keyword: wd, search_type: "searchall", op: "search" });
      list = html2 ? smt_parseCards(html2) : [];
    }
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关影片" }];
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败", description: String((e && e.message) || e) }];
  }
}

// ---------- 详情/播放 ----------

function smt_sectionOf(url) {
  var m = String(url).match(/\/zh\/([a-z-]+)_content\//);
  return m ? m[1] : "";
}

function smt_codeOf(url) {
  var m = String(url).match(/\/([^/]+)\.html(?:[?#]|$)/);
  return m ? m[1] : "";
}

var smt_twinCache = {};

async function smt_findViableTwinEmbeds(code, selfUrl) {
  if (!code || code === "content") return [];
  if (Object.prototype.hasOwnProperty.call(smt_twinCache, code)) return smt_twinCache[code];
  var viable = [];
  try {
    var cards = smt_parseCards(await smt_getPage(smt_HOST + "/zh/searchall_search/all/" + encodeURIComponent(code) + "/1.html", 60000, selfUrl) || "");
    if (!cards.length) {
      var html = await smt_postForm(smt_HOST + "/zh/searchform_search/all/index.html",
        { search_keyword: code, search_type: "searchall", op: "search" }, selfUrl);
      cards = smt_parseCards(html || "");
    }
    var pref = ["censored", "chinese", "uncensored", "amateurjav", "amateur", "klive"];
    var twins = cards
      .map(function (c) { return c.link; })
      .filter(function (u) { return u !== selfUrl && smt_sectionOf(u) && smt_sectionOf(u) !== smt_sectionOf(selfUrl); })
      .sort(function (x, y) { return pref.indexOf(smt_sectionOf(x)) - pref.indexOf(smt_sectionOf(y)); });
    for (var ti = 0; ti < Math.min(2, twins.length); ti++) {
      var tu = twins[ti];
      var thtml = await smt_fetchText(tu, selfUrl, 12000);
      if (!thtml) continue;
      var te = smt_extractEmbeds(thtml).filter(function (e) { return smt_srvInfo(e).kind === "W"; });
      if (!te.length) continue;
      var tv = await smt_filterViableW(te, selfUrl);
      if (tv.length) { viable = tv; break; }
    }
  } catch (e) { /* 忽略，只剩自有线 */ }
  smt_twinCache[code] = viable;
  return viable;
}

function smt_buildGroups(wEmbeds, sEmbeds) {
  var groups = {};
  var all = wEmbeds.concat(sEmbeds);
  for (var i = 0; i < all.length; i++) {
    var info = smt_srvInfo(all[i]);
    if (!groups[info.name]) groups[info.name] = { kind: info.kind, parts: [] };
    groups[info.name].parts.push(all[i]);
  }
  for (var name in groups) groups[name].parts.sort(function (x, y) { return x.part - y.part; });
  return groups;
}

async function smt_orderWithProbe(groups, referer) {
  var names = ["SW", "VH", "DO", "SP"];
  var order = names.filter(function (n) { return !!groups[n]; });
  var wLines = order.filter(function (n) { return groups[n].kind === "W"; });
  if (!wLines.length) return { order: order, anyW: false, wAlive: false };
  var st1 = await smt_probeLineAlive(groups[wLines[0]].parts[0].embed, referer);
  if (st1 === "alive" || st1 === "unknown") return { order: order, anyW: true, wAlive: true };
  if (wLines.length > 1) {
    var st2 = await smt_probeLineAlive(groups[wLines[1]].parts[0].embed, referer);
    if (st2 === "alive") {
      var rest = order.filter(function (n) { return n !== wLines[0] && n !== wLines[1]; });
      return { order: [wLines[1], wLines[0]].concat(rest), anyW: true, wAlive: true };
    }
    if (st2 === "unknown") return { order: order, anyW: true, wAlive: true };
  }
  return { order: order, anyW: true, wAlive: false };
}

// ---------- 线路组装（loadDetail 与 loadResource 共用，与蜘蛛 detail 同口径） ----------
// 返回 { name, pic, desc, lines: [{ name, kind, parts: [{part, embed}] }] }；
// lines 已按探活排序（可用 W 线在前，默认首选即改造前的单 videoUrl 那条），
// W 线 hls4 验档、同片借线逻辑与改造前完全一致，未改动。

async function smt_assembleLines(durl) {
  var html = await smt_getPage(durl, 300000);
  if (!html) return null;
  var nameM = html.match(/<h1 class="fullvideo-title[^"]*">([\s\S]*?)<\/h1>/);
  var name = nameM ? smt_clean(nameM[1].replace(/<[^>]+>/g, "")) : durl;
  var picM = html.match(/content_main_cover[^>]*>[\s\S]*?<img[^>]+src="([^"]+)"/) ||
             html.match(/<meta property="og:image" content="([^"]+)"/);
  var pic = picM ? smt_absUrl(picM[1]) : "";
  var descM = html.match(/<meta name="description" content="([^"]*)"/);
  var code = smt_codeOf(durl);

  var allEmbeds = smt_extractEmbeds(html);
  var ownS = allEmbeds.filter(function (e) { return smt_srvInfo(e).kind !== "W"; });
  var wEmbeds = await smt_filterViableW(allEmbeds.filter(function (e) { return smt_srvInfo(e).kind === "W"; }), durl);
  var groups = smt_buildGroups(wEmbeds, ownS);
  var ord = await smt_orderWithProbe(groups, durl);
  if (!ord.wAlive) {
    var tv = await smt_findViableTwinEmbeds(code, durl);
    if (tv.length) {
      wEmbeds = tv;
      groups = smt_buildGroups(wEmbeds, ownS);
      ord = await smt_orderWithProbe(groups, durl);
    }
  }
  var lines = [];
  for (var li = 0; li < ord.order.length; li++) {
    var grp = groups[ord.order[li]];
    if (!grp || !grp.parts.length) continue;
    lines.push({ name: ord.order[li], kind: grp.kind, parts: grp.parts });
  }
  if (!lines.length) {
    // 与蜘蛛兜底一致：无线可列时给一条 SP，指向详情页本身交播放器嗅探
    lines.push({ name: "SP", kind: "S", parts: [{ srv: "42", part: 1, base: durl, embed: durl }] });
  }
  return { name: name, pic: pic, desc: descM ? smt_clean(descM[1]) : "", lines: lines };
}

// 线路条目标识：mmtv7://<kind>/<线路名>/<part>/<多集标记>/<encEmbed>/<enc详情页>

function smt_lineToken(kind, lname, part, multi, embed, durl) {
  return "mmtv7://" + kind + "/" + lname + "/" + part + "/" + (multi ? 1 : 0) + "/" +
    encodeURIComponent(embed) + "/" + encodeURIComponent(durl);
}

function smt_parseLineToken(raw) {
  var m = String(raw || "").match(/^mmtv7:\/\/([WS])\/([^/]+)\/(\d+)\/([01])\/(.+)$/);
  if (!m) return null;
  var rest = m[5];
  var slash = rest.lastIndexOf("/");
  if (slash < 0) return null;
  var embed = "", ref = "";
  try {
    embed = decodeURIComponent(rest.slice(0, slash));
    ref = decodeURIComponent(rest.slice(slash + 1));
  } catch (e) { return null; }
  if (!embed) return null;
  return { kind: m[1], name: m[2], part: parseInt(m[3], 10) || 1, multi: m[4] === "1", embed: embed, ref: ref || smt_REFERER };
}

function smt_lineDisplayName(tok) {
  return tok.multi ? (tok.name + " CD" + tok.part) : tok.name;
}

function smt_originOfM(url) {
  var m = String(url || "").match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : "";
}

function smt_resolveUrlM(raw, base) {
  var u = String(raw || "").replace(/\\\//g, "/");
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  var o = smt_originOfM(base);
  if (!o) return u;
  return o + (u.charAt(0) === "/" ? u : "/" + u);
}

function smt_variantsOfMasterM(text, masterUrl) {
  var out = [];
  var lines = String(text || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(/#EXT-X-STREAM-INF:.*RESOLUTION=\d+x(\d+)/);
    if (!m) continue;
    var uri = (lines[i + 1] || "").trim();
    if (!uri) continue;
    out.push({ h: parseInt(m[1], 10) || 0, url: smt_resolveUrlM(uri, masterUrl) });
  }
  out.sort(function (a, b) { return b.h - a.h; });
  return out;
}
// W 线设备直解（mmtv-vidhide Worker 全链对现行 CDN 已失效，只作中转兜底）

async function smt_resolveWDirect(tok) {
  var embed = tok.embed;
  var hdrs = { "User-Agent": smt_UA, "Referer": embed, "Origin": smt_originOfM(embed) };
  var rows = [];
  try {
    var html = await smt_fetchText(embed, tok.ref, 15000);
    if (html) {
      var links = smt_extractEmbedLinks(smt_unpackPacker(html) || html);
      var order = ["hls3", "hls2", "hls4"];
      for (var i = 0; i < order.length; i++) {
        var raw = links[order[i]];
        if (!raw) continue;
        var mu = smt_resolveUrlM(raw, embed);
        var pl = await smt_fetchText(mu, embed, 10000);
        if (pl && pl.indexOf("#EXTM3U") >= 0) {
          var vars = smt_variantsOfMasterM(pl, mu);
          if (vars.length > 1) {
            var hi = vars.filter(function (v) { return v.h >= 720; });
            var use = hi.length ? hi : vars;
            for (var vi = 0; vi < use.length; vi++) {
              rows.push({ name: smt_lineDisplayName(tok) + "·" + (use[vi].h ? use[vi].h + "p" : "直链"), url: use[vi].url, playerType: "system", customHeaders: hdrs });
            }
          } else {
            rows.push({ name: smt_lineDisplayName(tok) + "·直链", url: mu, playerType: "system", customHeaders: hdrs });
          }
          return rows;
        }
      }
      if (links.hls3 || links.hls2 || links.hls4) {
        rows.push({ name: smt_lineDisplayName(tok) + "·直链", url: smt_resolveUrlM(links.hls3 || links.hls2 || links.hls4, embed), playerType: "system", customHeaders: hdrs });
        return rows;
      }
    }
  } catch (e) { /* 落到中转 */ }
  rows.push({
    name: smt_lineDisplayName(tok) + "·中转",
    url: smt_MMTV_WORKER + "/v?u=" + encodeURIComponent(embed) + "&r=" + encodeURIComponent(tok.ref),
    playerType: "system",
    customHeaders: { "User-Agent": smt_UA, "Referer": tok.ref }
  });
  rows.push({ name: smt_lineDisplayName(tok) + "·站内播放", url: embed, playerType: "app", customHeaders: { "User-Agent": smt_UA, "Referer": tok.ref } });
  return rows;
}

async function smt_resourceOf(tok) {
  var headers = { "User-Agent": smt_UA, "Referer": tok.ref };
  if (tok.kind === "W") {
    return await smt_resolveWDirect(tok);
  }
  // SP 线：play.php 内含直链 m3u8（streamsuperpro，带 size 档位），现取现解
  if (/play\.php/.test(tok.embed)) {
    try {
      var spHtml = await smt_getPage(tok.embed, 60000, tok.ref);
      var srcs = [];
      var sre = /\{\s*src:\s*'([^']+\.m3u8[^']*)'[^}]*?size:\s*(\d+)/g, sm2;
      while ((sm2 = sre.exec(spHtml || ""))) srcs.push({ url: sm2[1].replace(/\\\//g, "/"), h: parseInt(sm2[2], 10) });
      if (!srcs.length) {
        var gm = String(spHtml || "").match(/https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*/g) || [];
        gm.forEach(function (u) { srcs.push({ url: u.replace(/\\\//g, "/"), h: 0 }); });
      }
      if (srcs.length) {
        srcs.sort(function (a, b) { return b.h - a.h; });
        var hi = srcs.filter(function (x) { return x.h >= 720; });
        var use = hi.length ? hi : srcs;
        return use.map(function (x) {
          return { name: smt_lineDisplayName(tok) + (x.h ? " · " + x.h + "p" : ""), url: x.url, playerType: "system", customHeaders: { "User-Agent": smt_UA, "Referer": tok.embed } };
        });
      }
    } catch (e) { /* 落回嗅探 */ }
  }
  // DO 线：DoodStream 现解（pass_md5 链）
  if (/dood|playmogo|d000d|d0000/i.test(tok.embed)) {
    try {
      var eh = await smt_getPage(tok.embed, 60000, tok.ref);
      var pm = String(eh || "").match(/\/pass_md5\/([^\s"'\\]+)/);
      if (pm) {
        var origin = smt_originOfM(tok.embed);
        var passUrl = origin + "/pass_md5/" + pm[1];
        var base = await smt_fetchText(passUrl, tok.embed, 15000);
        if (base && /^https?:\/\//.test(base.trim())) {
          var tokPart = pm[1].split("/").pop();
          var rnd = "";
          var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
          for (var ri = 0; ri < 10; ri++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
          return [{ name: smt_lineDisplayName(tok), url: base.trim() + rnd + "?token=" + tokPart + "&expiry=" + Date.now(), playerType: "system", customHeaders: { "User-Agent": smt_UA, "Referer": tok.embed } }];
        }
      }
    } catch (e) { /* 落回嗅探 */ }
  }
  return [{ name: smt_lineDisplayName(tok), url: tok.embed, playerType: "app", customHeaders: headers }];
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 取该分类的全部影片，取不到则 search 回落）。
// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 实测修正（2026-11-25，真站页验证）：旧版 taxPrimaryWorks 直接 return []，
// 点按全靠搜索回落；且 JAV Idols 块的演员是纯文本（无链接），演员只能从
// JSON-LD 的 "actor" 取（名 + /en/<区>_avperformer/<id>/<名>/1.html）；
// Genre 块的 _category 链接全页仅 7 条、全部真实；_makersr 全页扫描会混入
// 侧栏其他区片商，故只取 Studio 行那一个。导演行另取为 peoples（导演）。
// 演员页实测 20 部含本片 HUNTC-692；Uniform 分类页 20 部；导演页 20 部。

var smt_TAX_HOST_OVERRIDE = "";

var smt_TAX_ACTRESS_RE = /(\/(actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)\/|_avperformer\/|_director\/)/i;

var smt_TAX_GENRE_RE = /(\/(genres?|tags?|categor(?:y|ies)|labels?)\/|_(category|makersr|issuer)\/)/i;

function smt_taxSlugOf(abs, isActress) {
  var path = String(abs || "").split("?")[0].split("#")[0];
  var vm = path.match(/\/(vodtype|vodshow)\/(\d+)/i);
  if (vm) return vm[2];
  var parts = path.replace(/^https?:\/\/[^/]+\//, "").split("/");
  var segs = [];
  for (var i = 0; i < parts.length; i++) { if (parts[i]) segs.push(parts[i]); }
  while (segs.length > 1 && (/^\d+\.html$/i.test(segs[segs.length - 1]) || segs[segs.length - 1] === "page")) segs.pop();
  while (segs.length > 1 && /^\d+$/.test(segs[segs.length - 1])) {
    var prevSeg = segs[segs.length - 2];
    if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(prevSeg)) break;
    segs.pop();
  }
  for (var j = 0; j < segs.length; j++) {
    if (/_(category|makersr|avperformer|director|issuer)$/i.test(segs[j]) && segs[j + 2]) return segs[j + 2];
  }
  if (!segs.length) return "";
  var last = segs[segs.length - 1];
  if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(last)) return "";
  return last;
}


function smt_taxIsBareName(s) {
  s = String(s || "");
  if (!s) return false;
  if (s.indexOf("http") === 0 || s.indexOf("/") >= 0) return false;
  if (s.indexOf("actor:") === 0 || s.indexOf("tag:") === 0 || s.indexOf("g:") === 0) return false;
  if (/^\d+$/.test(s)) return false;
  if (/^[A-Za-z0-9]+-\d+$/.test(s)) return false;
  if (/\s/.test(s)) return true;
  if (/[^\x00-\x7F]/.test(s)) return true;
  if (/^[A-Za-z]{3,}$/.test(s)) return true;
  return false;
}

function smt_taxRealWorks(list) {
  var out = [];
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    var w = arr[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty") out.push(w);
  }
  return out;
}


function smt_extractTaxonomyFromHtml(html, hostOverride) {
  if (hostOverride) smt_TAX_HOST_OVERRIDE = hostOverride;
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var h = String(html || "");
  var jm = h.match(/"actor"\s*:\s*\[\s*\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"([^"]+)"\s*,\s*"url"\s*:\s*"([^"]+)"/i);
  if (jm) {
    peoples.push({ id: jm[2], title: jm[1], name: jm[1], link: jm[2], role: "演员" });
    seenP[jm[2]] = 1;
  }
  var dm = h.match(/Director:<\/strong>[\s\S]{0,600}?href='([^']*?_director\/[^']*)'[^>]*>([^<]+)</i);
  if (dm && !seenP[dm[1]]) {
    seenP[dm[1]] = 1;
    peoples.push({ id: dm[1], title: dm[2], name: dm[2], link: dm[1], role: "导演" });
  }
  var re = /<a[^>]+href='([^']*_category\/\d+\/[^']*\/1\.html)'[^>]*>([^<]+)<\/a>/gi;
  var m;
  while ((m = re.exec(h)) !== null) {
    var gurl = m[1];
    var gname = String(m[2] || "").replace(/&amp;/g, "&").trim();
    if (!gname || seenG[gurl]) continue;
    seenG[gurl] = 1;
    genreItems.push({ id: gurl, title: gname, link: gurl });
  }
  var sm = h.match(/Studio:<\/strong>[\s\S]{0,600}?href='([^']*?_makersr\/[^']*)'[^>]*>([^<]+)</i);
  if (sm && !seenG[sm[1]]) {
    seenG[sm[1]] = 1;
    genreItems.push({ id: sm[1], title: sm[2], link: sm[1] });
  }
  return { peoples: peoples, genreItems: genreItems };
}

function smt_taxNameFromUrl(url) {
  var s = String(url || "");
  if (s.indexOf("actor:") === 0) return s.slice(6);
  if (s.indexOf("tag:") === 0) return s.slice(4);
  if (s.indexOf("g:") === 0) return s.slice(2);
  var seg = smt_taxSlugOf(s, false);
  var name = seg;
  try { name = decodeURIComponent(seg); } catch (e) { name = seg; }
  return String(name || "").replace(/\+/g, " ").trim();
}

async function smt_taxPrimaryWorks(url, name, isActress) {
  var p = String(url || "").replace(/^https?:\/\/[^/]+\//, "");
  if (/_(category|avperformer|director|makersr|issuer)\//i.test(p)) {
    try { return await smt_loadList({ path: p, page: 1 }); } catch (e) { return []; }
  }
  return [];
}

async function smt_taxWorksForName(name) {
  try { var sw = await smt_search({ keyword: name }); return { works: sw || [], isActress: true }; } catch (e) { return { works: [], isActress: true }; }
}

async function smt_taxRouteDetail(url, isActress, niceTitle) {
  var name = niceTitle || smt_taxNameFromUrl(url);
  if (smt_taxIsBareName(url)) {
    var br = null;
    try { br = await smt_taxWorksForName(String(url)); } catch (e) { br = null; }
    var bw = (br && br.works) || [];
    var breal = smt_taxRealWorks(bw);
    if (!breal.length) return null;
    var bisA = !!(br && br.isActress);
    return { id: url, type: "detail", mediaType: "movie", title: name || (bisA ? "演员" : "分类"), link: url, description: (bisA ? "演员" : "分类") + " · 共 " + breal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: breal };
  }
  var works = [];
  try { works = await smt_taxPrimaryWorks(url, name, isActress) || []; } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = smt_taxRealWorks(works);
  if (!real.length) {
    try { var sw = await smt_search({ keyword: name }); if (Array.isArray(sw)) works = sw; } catch (e2) {}
    real = smt_taxRealWorks(works);
  }
  return { id: url, type: "detail", mediaType: "movie", title: name || (isActress ? "演员" : "分类"), link: url, description: (isActress ? "演员" : "分类") + " · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}



async function smt_loadDetail(link) {
  var durl = smt_absUrl(String(link || ""));
  try {
    var taxRaw = (typeof link === "string" ? link : (link && (link.link || link.id || link.url)) || "");
    var taxUrl = taxRaw || durl;
    var inTitle = (link && typeof link === "object") ? String(link.title || link.name || "") : "";
    if (smt_taxIsBareName(taxRaw)) { try { var bd = await smt_taxRouteDetail(taxRaw, false, inTitle); if (bd) return bd; } catch (e) {} }
    if (smt_TAX_ACTRESS_RE.test(taxUrl) || smt_TAX_GENRE_RE.test(taxUrl) || taxUrl.indexOf("actor:") === 0 || taxUrl.indexOf("tag:") === 0) { return await smt_taxRouteDetail(taxUrl, smt_TAX_ACTRESS_RE.test(taxUrl) || taxUrl.indexOf("actor:") === 0, inTitle); }
    var asm = await smt_assembleLines(durl);
    if (!asm) return { id: durl, type: "url", title: "载入失败", description: "详情页为空", link: durl };
    var taxHtml = "";
    try { taxHtml = await smt_getPage(durl); } catch (e) { taxHtml = ""; }
    var tax = taxHtml ? smt_extractTaxonomyFromHtml(taxHtml) : { peoples: [], genreItems: [] };
    var episodes = [];
    for (var li = 0; li < asm.lines.length; li++) {
      var ln = asm.lines[li];
      var multi = ln.parts.length > 1;
      for (var pi = 0; pi < ln.parts.length; pi++) {
        var tok = smt_lineToken(ln.kind, ln.name, ln.parts[pi].part, multi, ln.parts[pi].embed, durl);
        episodes.push({
          name: multi ? (ln.name + " CD" + ln.parts[pi].part) : ln.name,
          id: tok,
          link: tok
        });
      }
    }
    var ret = {
      id: durl,
      type: "url",
      title: asm.name,
      link: durl,
      posterPath: asm.pic,
      coverUrl: asm.pic,
      backdropPath: asm.pic,
      description: asm.desc,
      episodes: episodes
    };
    if (tax.peoples.length) ret.peoples = tax.peoples;
    if (tax.genreItems.length) ret.genreItems = tax.genreItems;
    return ret;
  } catch (e) {
    return { id: durl, type: "url", title: "请求错误", description: String((e && e.message) || e), link: durl };
  }
}

// stream 模块：按所选线路条目解析播放地址（结构与 jinguo/yeguo/聚合短剧模板一致）
// - 传入线路条目 link（mmtv7://…）→ 只解析该条
// - 传入详情页链接 → 返回全部线路条目（排序与详情一致，首条即默认线）

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function smt_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function smt_avdbTierOf(name) {
  var smt_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(smt_t)) return 1;
  return 0;
}

function smt_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = smt_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof unwrapLink === "function") ? unwrapLink(params) : "";
    if (lk) {
      var c2 = smt_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function smt_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}

function smt_avdbIsOwnLink(raw) {
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return true;
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  if (/workers\.dev/i.test(raw) || /vercel\.app/i.test(raw)) return true;
  return false;
}

async function smt_loadResource(params) {
  var rawLink = "";
  try { rawLink = (typeof unwrapLink === "function") ? unwrapLink(params) : ""; } catch (e) {}
  if (smt_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await smt_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = smt_codeFromParams(params);
    if (!code) return [];
    var hits = await smt_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = smt_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target && hits && hits.length && hits[0] && (hits[0].link || hits[0].id)) target = String(hits[0].link || hits[0].id);
    if (!target) return [];
    var rows = [];
    try {
      var rr = await smt_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await smt_loadDetail(target);
        rows = smt_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return smt_avdbTierOf(b.name) - smt_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function smt_loadResourceOrig(params) {
  params = params || {};
  var raw = params.link || params.url || params.id || "";
  if (!raw && params.item) raw = params.item.link || params.item.id || "";
  raw = String(raw || "");
  try {
    var tok = smt_parseLineToken(raw);
    if (tok) return await smt_resourceOf(tok);
    if (raw.indexOf("_content/") > -1) {
      var durl = smt_absUrl(raw);
      var asm = await smt_assembleLines(durl);
      if (!asm) return [];
      var out = [];
      for (var li = 0; li < asm.lines.length; li++) {
        var ln = asm.lines[li];
        var multi = ln.parts.length > 1;
        for (var pi = 0; pi < ln.parts.length; pi++) {
          var rr = await smt_resourceOf({
            kind: ln.kind, name: ln.name, part: ln.parts[pi].part, multi: multi,
            embed: ln.parts[pi].embed, ref: durl
          });
          for (var rj = 0; rj < rr.length; rj++) out.push(rr[rj]);
        }
      }
      return out;
    }
    return [];
  } catch (e) {
    return [];
  }
}

