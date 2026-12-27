/* Visitor log. Runs on Vercel's servers (never in the browser, and not with `npx serve`) and prints one line to the
   project's Logs each time somebody opens the site:
     [visit] ip=203.0.113.7 page=/headsup
     [visit] ip=203.0.113.7 page=offline-copy
   The service worker opens pages from the phone's own copy, so those visits never ask the server for the page. They
   only show up through the browser's update check of /sw.js, which is logged as "offline-copy". A first visit logs both.
   Nothing is stored apart from Vercel's logs, and logging must never stop a page from loading. */
export const config = {
  matcher: ['/', '/impostor', '/pictionary', '/headsup', '/drawpass', '/sw.js']
};

export default function middleware(request) {
  try {
    var path = new URL(request.url).pathname;
    var accept = request.headers.get('accept') || '';
    // Page loads ask for HTML. The service worker downloading its copies does not, so it isn't counted.
    if (path === '/sw.js' || accept.indexOf('text/html') >= 0) {
      var ip = request.headers.get('x-real-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
      console.log('[visit] ip=' + ip + ' page=' + (path === '/sw.js' ? 'offline-copy' : path));
    }
  } catch (e) { /* carry on to the page */ }
  return new Response(null, { headers: { 'x-middleware-next': '1' } }); // continue to the static file
}
