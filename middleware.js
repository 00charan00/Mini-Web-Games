/* Visitor log. Runs on Vercel's servers (never in the browser, and not with `npx serve`) and prints one line to the
   project's Logs each time somebody opens the site:
     [visit] ip=203.0.113.7 page=/headsup city="Chennai" country=IN device=Android browser=Chrome from=instagram.com
   City and country are Vercel's guess from the IP address. "from" is only the website name of the link they followed,
   or "-" when the browser doesn't say. Anything unknown is "-".
   The service worker opens pages from the phone's own copy, so those visits never ask the server for the page. They
   only show up through the browser's update check of /sw.js, logged as page=offline-copy. A first visit logs both.
   Nothing is stored apart from Vercel's logs, and logging must never stop a page from loading. */
export const config = {
  matcher: ['/', '/impostor', '/pictionary', '/headsup', '/drawpass', '/sw.js']
};

// First match wins: most browsers also claim to be Chrome or Safari, and Android also says Linux.
var DEVICES = [[/iPhone|iPod/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']];
var BROWSERS = [[/Instagram/, 'Instagram'], [/FBAN|FBAV/, 'Facebook'], [/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\/|OPT\/|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung'],
  [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']];

function match(list, text) {
  for (var i = 0; i < list.length; i++) if (list[i][0].test(text)) return list[i][1];
  return 'other';
}

/** Keeps a value on one line and unable to imitate another field. */
function clean(value) { return String(value).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029"=]/g, ' ').trim().slice(0, 60); }

function cityName(value) {
  try { value = decodeURIComponent(value); } catch (e) { /* not encoded */ }
  return clean(value);
}

function cameFrom(referer, ownHost) {
  try {
    var host = new URL(referer).hostname;
    return host && host !== ownHost ? clean(host) : '-';
  } catch (e) { return '-'; }
}

export default function middleware(request) {
  try {
    var url = new URL(request.url), path = url.pathname;
    var get = function (name) { return request.headers.get(name) || ''; };
    // Page loads ask for HTML. The service worker downloading its copies does not, so it isn't counted.
    if (path === '/sw.js' || get('accept').indexOf('text/html') >= 0) {
      var agent = get('user-agent'), city = cityName(get('x-vercel-ip-city'));
      console.log('[visit] ip=' + (get('x-real-ip') || get('x-forwarded-for').split(',')[0].trim() || '-') +
        ' page=' + (path === '/sw.js' ? 'offline-copy' : path) +
        ' city=' + (city ? '"' + city + '"' : '-') +
        ' country=' + (clean(get('x-vercel-ip-country')) || '-') +
        ' device=' + match(DEVICES, agent) +
        ' browser=' + match(BROWSERS, agent) +
        ' from=' + cameFrom(get('referer'), url.hostname));
    }
  } catch (e) { /* carry on to the page */ }
  return new Response(null, { headers: { 'x-middleware-next': '1' } }); // continue to the static file
}
