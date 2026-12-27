/* Visitor log. Runs on Vercel's servers (never in the browser, and not with `npx serve`) and prints one line of
   JSON to the project's Logs each time somebody opens the site:
     {"event":"visit","txnId":"<uuid>","time":"10:51 PM  27/12/2026","ip":"203.0.113.7","page":"/headsup",
      "city":"Chennai","country":"IN","device":"Android","browser":"Chrome","from":"instagram.com"}
   txnId is new for every line: it names the log line, not the visitor. The time is Indian Standard Time.
   Turn the log on or off in visitor-log.config.js.
   City and country are Vercel's guess from the IP address. "from" is only the website name of the link they followed,
   or null when the browser doesn't say. Anything unknown is null.
   The service worker opens pages from the phone's own copy, so those visits never ask the server for the page. They
   only show up through the browser's update check of /sw.js, logged as page "offline-copy". A first visit logs both.
   Nothing is stored apart from Vercel's logs, and logging must never stop a page from loading. */
import { LOG_VISITS } from './visitor-log.config.js';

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

function clean(value) { return String(value).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ').trim().slice(0, 60) || null; }

function two(n) { return (n < 10 ? '0' : '') + n; }

/** Indian Standard Time as "HH:MM AM/PM  DD/MM/YYYY". India has no daylight saving: it is always UTC + 5:30. */
export function istTime(ms) {
  var d = new Date(ms + 330 * 60000), h = d.getUTCHours(); // shifted, so the UTC getters read Indian time
  return two(h % 12 || 12) + ':' + two(d.getUTCMinutes()) + (h < 12 ? ' AM' : ' PM') + '  ' +
    two(d.getUTCDate()) + '/' + two(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
}

function cityName(value) {
  try { value = decodeURIComponent(value); } catch (e) { /* not encoded */ }
  return clean(value);
}

function cameFrom(referer, ownHost) {
  try {
    var host = new URL(referer).hostname;
    return host && host !== ownHost ? clean(host) : null;
  } catch (e) { return null; }
}

export default function middleware(request) {
  try {
    var url = new URL(request.url), path = url.pathname;
    var get = function (name) { return request.headers.get(name) || ''; };
    // Page loads ask for HTML. The service worker downloading its copies does not, so it isn't counted.
    if (LOG_VISITS && (path === '/sw.js' || get('accept').indexOf('text/html') >= 0)) {
      var agent = get('user-agent');
      console.log(JSON.stringify({
        event: 'visit',
        txnId: crypto.randomUUID(),
        time: istTime(Date.now()),
        ip: clean(get('x-real-ip') || get('x-forwarded-for').split(',')[0]),
        page: path === '/sw.js' ? 'offline-copy' : path,
        city: cityName(get('x-vercel-ip-city')),
        country: clean(get('x-vercel-ip-country')),
        device: match(DEVICES, agent),
        browser: match(BROWSERS, agent),
        from: cameFrom(get('referer'), url.hostname)
      }));
    }
  } catch (e) { /* carry on to the page */ }
  return new Response(null, { headers: { 'x-middleware-next': '1' } }); // continue to the static file
}
