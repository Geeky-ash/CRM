type Ctx = { params: Promise<{ slug: string }> };

/** GET /api/public/embed/:slug — a script that adds the chat bubble to any website. */
export async function GET(request: Request, { params }: Ctx) {
  const { slug } = await params;
  const origin = process.env.APP_URL?.replace(/\/$/, '') || new URL(request.url).origin;
  const src = `${origin}/widget/${encodeURIComponent(slug)}`;
  const js = `(function(){if(window.__crmChat)return;window.__crmChat=1;
var b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Chat with us');
b.style.cssText='position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;background:#2952e3;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.2);cursor:pointer;z-index:2147483646;font:600 22px system-ui';
b.textContent='\\u{1F4AC}';
var f=document.createElement('iframe');f.src=${JSON.stringify(src)};f.title='Chat';
f.style.cssText='position:fixed;right:20px;bottom:88px;width:min(380px,calc(100vw - 40px));height:min(560px,calc(100vh - 120px));border:0;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.2);z-index:2147483647;display:none;background:#fff';
b.onclick=function(){f.style.display=f.style.display==='none'?'block':'none'};
document.body.appendChild(f);document.body.appendChild(b);})();`;
  return new Response(js, { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
