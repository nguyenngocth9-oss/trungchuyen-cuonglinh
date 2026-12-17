
/* ================= V7.2.5 PWA ================= */
let deferredPWAInstallPrompt = null;

(function initPWA(){
  try{
    if("serviceWorker" in navigator){
      navigator.serviceWorker.register("./sw.js").then(reg=>{
        // Kiểm tra bản mới khi mở app
        setTimeout(()=>{ try{ reg.update(); }catch(e){} }, 1500);
        reg.addEventListener("updatefound", ()=>{
          const nw = reg.installing;
          if(!nw) return;
          nw.addEventListener("statechange", ()=>{
            if(nw.state === "installed" && navigator.serviceWorker.controller){
              showPWAUpdateNotice();
            }
          });
        });
      }).catch(()=>{});
    }

    window.addEventListener("beforeinstallprompt", e=>{
      e.preventDefault();
      deferredPWAInstallPrompt = e;
      showPWAInstallButton();
    });

    window.addEventListener("appinstalled", ()=>{
      deferredPWAInstallPrompt = null;
      hidePWAInstallButton();
    });

    // iOS không phát beforeinstallprompt: vẫn hiển thị nút hướng dẫn.
    if(isIOSPWADevice() && !isStandalonePWA()){
      setTimeout(showPWAInstallButton, 800);
    } else if(!isStandalonePWA()){
      setTimeout(showPWAInstallButton, 1200);
    }
  }catch(e){}
})();

function isStandalonePWA(){
  return window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
}
function isIOSPWADevice(){
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function showPWAInstallButton(){
  const b=document.getElementById("pwaInstallBtn");
  if(b && !isStandalonePWA()) b.hidden=false;
}
function hidePWAInstallButton(){
  const b=document.getElementById("pwaInstallBtn");
  if(b) b.hidden=true;
}
window.closePWAHelp=function(){
  const x=document.getElementById("pwaInstallHelp"); if(x) x.hidden=true;
};
window.installPWA=async function(){
  if(isStandalonePWA()) return;
  if(deferredPWAInstallPrompt){
    try{
      deferredPWAInstallPrompt.prompt();
      await deferredPWAInstallPrompt.userChoice;
    }catch(e){}
    deferredPWAInstallPrompt=null;
    hidePWAInstallButton();
    return;
  }
  const box=document.getElementById("pwaInstallHelp");
  const txt=document.getElementById("pwaHelpText");
  if(!box || !txt) return;
  if(isIOSPWADevice()){
    txt.innerHTML = "Trên iPhone/iPad: mở trang bằng <b>Safari</b> → bấm <b>Chia sẻ</b> → chọn <b>Thêm vào Màn hình chính</b> → <b>Thêm</b>.";
  }else{
    txt.innerHTML = "Trên Android: mở bằng Chrome → chọn <b>⋮</b> → <b>Cài đặt ứng dụng</b> hoặc <b>Thêm vào màn hình chính</b>.";
  }
  box.hidden=false;
};
function showPWAUpdateNotice(){
  if(document.getElementById("pwaUpdateNotice")) return;
  const d=document.createElement("div");
  d.id="pwaUpdateNotice";
  d.style.cssText="position:fixed;left:12px;right:12px;bottom:70px;z-index:99998;background:#fff;border:1px solid #ddd;border-radius:14px;padding:12px 14px;box-shadow:0 8px 28px rgba(0,0,0,.18);font-weight:700";
  d.innerHTML='Có phiên bản mới. <button style="margin-left:8px;border:0;border-radius:8px;padding:7px 10px;background:#0f766e;color:#fff;font-weight:700" onclick="location.reload()">Cập nhật</button>';
  document.body.appendChild(d);
}

/* ================= V7.2.6 WEB PUSH ================= */
function urlBase64ToUint8Array(s){const p="=".repeat((4-s.length%4)%4),b=(s+p).replace(/-/g,"+").replace(/_/g,"/");const r=atob(b),a=new Uint8Array(r.length);for(let i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return a;}
async function getPushRegistration(){if(!("serviceWorker" in navigator)||!("PushManager" in window))throw new Error("Thiết bị/trình duyệt chưa hỗ trợ Web Push.");return navigator.serviceWorker.ready;}
async function savePushSubscription(sub){
  if(!me?.id||!sub) throw new Error("Chưa có tài khoản đăng nhập hoặc PushSubscription.");
  const j=sub.toJSON(),k=j.keys||{};
  if(!j.endpoint||!k.p256dh||!k.auth) throw new Error("PushSubscription thiếu endpoint/p256dh/auth.");
  const payload={
    p_endpoint:j.endpoint,
    p_p256dh:k.p256dh,
    p_auth:k.auth,
    p_user_agent:navigator.userAgent
  };
  let result=await sb.rpc("save_push_subscription",payload);
  // Một số project Supabase chưa làm mới schema cache sau khi tạo RPC.
  // Thử RPC dự phòng sau khi báo lỗi hàm chưa tồn tại.
  if(result.error && /could not find the function|schema cache|does not exist/i.test(result.error.message||"")){
    result=await sb.rpc("save_push_subscription_v2",payload);
  }
  if(result.error){
    const msg=result.error.message||result.error.details||"unknown";
    throw new Error("Supabase chưa có RPC lưu Push. Hãy chạy file V7.3.9_PUSH_RPC_REPAIR.sql trong Supabase SQL Editor, sau đó tải lại app.\n\nChi tiết: "+msg);
  }
  if(!result.data) throw new Error("Supabase không trả về bản ghi Push.");
  return true;
}
async function syncPushSubscription(){
  if(!me?.id) throw new Error("Vui lòng đăng nhập trước.");
  if(!("Notification" in window)) throw new Error("Thiết bị không hỗ trợ Notifications API.");
  if(!("serviceWorker" in navigator)) throw new Error("Thiết bị không hỗ trợ Service Worker.");
  if(!("PushManager" in window)) throw new Error("Trình duyệt này không hỗ trợ Web Push.");
  if(isIOSPWADevice() && !isStandalonePWA()){
    throw new Error("iPhone/iPad phải cài Trung Chuyển vào Màn hình chính rồi mở ứng dụng từ biểu tượng đó mới bật được thông báo khóa màn hình.");
  }
  if(!window.VAPID_PUBLIC_KEY) throw new Error("Thiếu VAPID_PUBLIC_KEY trong config.js.");
  const reg=await getPushRegistration();
  if(!reg||!reg.pushManager) throw new Error("Service Worker chưa sẵn sàng cho Push.");
  let sub=await reg.pushManager.getSubscription();
  if(!sub){
    let key;
    try{ key=urlBase64ToUint8Array(window.VAPID_PUBLIC_KEY); }
    catch(e){ throw new Error("VAPID_PUBLIC_KEY không hợp lệ."); }
    if(key.length!==65||key[0]!==4) throw new Error("VAPID_PUBLIC_KEY phải là khóa P-256 dài 65 byte.");
    try{
      sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    }catch(e){
      throw new Error("Thiết bị không tạo được PushSubscription: "+(e?.message||e?.name||"UnknownError"));
    }
  }
  await savePushSubscription(sub);
  return true;
}
window.enablePushNotifications=async function(){
  try{
    if(!me?.id)return alert("Vui lòng đăng nhập trước.");
    if(!("Notification" in window))return alert("Thiết bị không hỗ trợ thông báo web.");
    if(!("PushManager" in window))return alert("Trình duyệt chưa hỗ trợ Web Push.");
    if(isIOSPWADevice() && !isStandalonePWA()){
      return alert("📱 iPhone/iPad: trước tiên hãy mở Safari → Chia sẻ → Thêm vào Màn hình chính → mở app từ biểu tượng Trung Chuyển, rồi bấm lại nút này.");
    }
    const p=await Notification.requestPermission();
    if(p!=="granted")return alert("Bạn chưa cho phép thông báo. Hãy vào Cài đặt → Thông báo → Trung Chuyển và bật Cho phép thông báo.");
    await syncPushSubscription();
    alert("✅ Đã đăng ký thông báo khóa màn hình cho tài khoản này.");
    render();
  }catch(e){
    console.error("Push registration failed:",e);
    alert("❌ Không đăng ký được thông báo.\n\n"+(e?.message||String(e)));
  }
};
async function sendPushToUsers(ids,body,trip_id=null){try{ids=(ids||[]).map(String).filter(Boolean);if(!ids.length)return;await sb.functions.invoke("push-notify",{body:{recipient_user_ids:ids,title:"Trung Chuyển Nhà Xe",body:String(body||"Bạn có thông báo mới."),trip_id:trip_id?String(trip_id):null}});}catch(e){console.warn("Push notify:",e);}}
async function sendPushToRole(role,body,trip_id=null,excludeUserId=null){try{await sb.functions.invoke("push-notify",{body:{recipient_role:role,title:"Trung Chuyển Nhà Xe",body:String(body||"Bạn có thông báo mới."),trip_id:trip_id?String(trip_id):null,exclude_user_id:excludeUserId?String(excludeUserId):null}});}catch(e){console.warn("Push role:",e);}}
async function sendPushToDriver(id,body,tripId=null){return sendPushToUsers([id],body,tripId);}

/* Go Hải Tiến — Trung Chuyển Nhà Xe — V7.2.4 */
const {createClient}=supabase;let sb,me=null,trips=[],drivers=[],driversLoadedAt=0;
// Chặn các lần đồng bộ toàn bộ dữ liệu chạy chồng nhau.
let refreshInFlight=null;
const $=id=>document.getElementById(id);
const statusNames={wait:"Chờ phân công",assigned:"Đã phân công",received:"Tài xế đã nhận",arrived:"Đã đến điểm đón",picked:"Đã đón khách",done:"Đã trả khách",failed_pickup:"Không đón được",cancel:"Khách hủy"};
const nextStatus={assigned:["received","NHẬN ĐÓN"],received:["arrived","ĐÃ ĐÓN"],arrived:["picked","ĐÃ LÊN XE"],picked:["done","ĐÃ TRẢ KHÁCH"]};
function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}
function formatDateVN(value){
  const m=String(value||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m?`${m[3]}/${m[2]}/${m[1]}`:(value||"");
}
function formatTime(value){return String(value||"").slice(0,5);}


function supabaseConfig(){
  try{
    const u=String(window.SUPABASE_URL||localStorage.getItem("SUPABASE_URL")||"").trim();
    const k=String(window.SUPABASE_ANON_KEY||localStorage.getItem("SUPABASE_ANON_KEY")||"").trim();
    return {url:u,key:k};
  }catch(e){return {url:"",key:""}}
}
function supabaseSetup(){
  document.getElementById("app").innerHTML=`<div class="login"><div class="box">
    <div class="logo">🚐</div><h1>Trung Chuyển Nhà Xe</h1>
    <p class="muted">Thiết lập kết nối Supabase lần đầu</p>
    <form onsubmit="saveSupabaseConfig(event)">
      <div class="field"><label>Supabase Project URL</label>
        <input id="sbUrl" type="url" required placeholder="https://xxxx.supabase.co"></div>
      <div class="field"><label>Publishable / anon key</label>
        <input id="sbKey" type="text" required placeholder="eyJ..."></div>
      <button class="btn primary" style="width:100%">Lưu cấu hình & tiếp tục</button>
    </form>
    <div class="demo">Chỉ dùng Publishable/anon key. Không đưa service_role/secret key vào website.</div>
  </div></div>`;
}
function saveSupabaseConfig(e){
  e.preventDefault();
  const url=document.getElementById("sbUrl").value.trim().replace(/\/+$/,"");
  const key=document.getElementById("sbKey").value.trim();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url))return alert("Supabase Project URL không hợp lệ.");
  if(!key)return alert("Bạn chưa nhập Publishable/anon key.");
  localStorage.setItem("SUPABASE_URL",url);
  localStorage.setItem("SUPABASE_ANON_KEY",key);
  window.SUPABASE_URL=url;
  window.SUPABASE_ANON_KEY=key;
  sb=createClient(url,key);
  login();
}

function login(){document.getElementById("app").innerHTML=`<div class="login"><div class="box"><div class="logo">🚐</div><h1>Trung Chuyển Nhà Xe</h1><p class="muted">Đăng nhập hệ thống</p><form onsubmit="doLogin(event)"><div class="field"><label>Email hoặc tài khoản Auth</label><input id="email" type="email" required placeholder="email"></div><div class="field"><label>Mật khẩu</label><input id="pass" type="password" required></div><button class="btn primary" style="width:100%">Đăng nhập</button></form><div class="demo">Tài khoản phải được tạo trong Supabase Authentication.<br>Không đặt service_role key vào website.</div></div></div>`}
async function doLogin(e){
  e.preventDefault();

  const email = $("email").value.trim();
  const password = $("pass").value;

  if(!email || !password) return;

  try{
    // Đảm bảo session cũ không còn ảnh hưởng
    try{
      await sb.auth.signOut({scope:"local"});
    }catch(e){
      console.warn("Clear old session:", e);
    }

    // Xóa session Supabase cũ trong trình duyệt
    try{
      const projectRef = new URL(window.SUPABASE_URL).hostname.split(".")[0];

      Object.keys(localStorage).forEach(key=>{
        if(key.startsWith(`sb-${projectRef}-`)){
          localStorage.removeItem(key);
        }
      });
    }catch(e){
      console.warn("Clear local session:", e);
    }

    // Tạo Supabase client mới hoàn toàn
    sb = createClient(
      window.SUPABASE_URL,
      window.SUPABASE_ANON_KEY
    );

    // Đăng nhập tài khoản mới
    const {error} = await sb.auth.signInWithPassword({
      email,
      password
    });

    if(error){
      alert(error.message);
      return;
    }

    // Xóa dữ liệu phiên cũ của app
    me = null;
    trips = [];
    drivers = [];

    // Đọc lại profile + dữ liệu bằng session mới
    await load();

  }catch(error){
    console.error("Login error:", error);
    alert(error?.message || "Không thể đăng nhập");
  }
}
let lastTripSignature="";
let realtimePollTimer=null;
let lastRealtimeAt=0;
const recentNoticeKeys=new Map();
let driverNoticeCount=0;

function tripSignature(rows){
  return (rows||[]).map(t=>[
    t.id,t.driver_id,t.status,t.name,t.phone,t.passenger_count,t.trip_date,
    t.pickup_time,t.pickup,t.dropoff,t.note,t.pickup_lat,t.pickup_lng,t.dropoff_lat,t.dropoff_lng
  ].join("¦")).sort().join("§");
}
function noticeOnce(key,text){
  const now=Date.now();
  const prev=recentNoticeKeys.get(key)||0;
  if(now-prev<12000)return false;
  recentNoticeKeys.set(key,now);
  notifySound(text);
  if(me?.role==="driver") driverNoticeCount++;
  renderRealtimeNotice(text);
  return true;
}
function renderRealtimeNotice(text=""){
  const host=document.getElementById("realtimeNoticeHost");
  const badge=document.getElementById("driverNoticeBadge");
  if(badge && me?.role==="driver") badge.textContent=String(driverNoticeCount||0);
  if(!host||!text)return;
  const el=document.createElement("div");
  el.className="realtime-toast";
  el.innerHTML=`<b>🔔 Thông báo mới</b><span>${esc(text)}</span>`;
  host.appendChild(el);
  setTimeout(()=>el.classList.add("show"),20);
  setTimeout(()=>{el.classList.remove("show");setTimeout(()=>el.remove(),250)},5000);
}
function clearDriverNoticeCount(){driverNoticeCount=0;const b=document.getElementById("driverNoticeBadge");if(b)b.textContent="0";}

// V7.5.9: Chuyến cố định được lưu tập trung trên Supabase, không phụ thuộc localStorage từng máy.
let fixedTripTemplateChannel=null, fixedTripTemplateSyncBusy=false;
async function loadSharedFixedTripTemplates({quiet=false}={}){
  if(!sb || fixedTripTemplateSyncBusy) return;
  fixedTripTemplateSyncBusy=true;
  try{
    const {data,error}=await sb.from("fixed_trip_templates").select("id,time,name,pickup,dropoff,updated_at").order("time");
    if(error){
      console.warn("Không tải được danh sách chuyến dùng chung:",error.message);
      if(!quiet) alert("Chưa đồng bộ được danh sách chuyến dùng chung. Hãy chạy SQL V7.5.9_FIXED_TRIP_TEMPLATES.sql trong Supabase.");
      return;
    }
    if(Array.isArray(data) && data.length){
      fixedTripTemplates=data.map(x=>({id:String(x.id),time:x.time,name:x.name,pickup:x.pickup,dropoff:x.dropoff}));
      localStorage.setItem("trungchuyen_fixed_trip_templates",JSON.stringify(fixedTripTemplates));
    }else if(!data?.length && fixedTripTemplates.length){
      // Thiết bị đầu tiên khởi tạo bảng dùng chung từ danh sách hiện có.
      const rows=fixedTripTemplates.map(x=>({id:String(x.id),time:x.time,name:x.name,pickup:x.pickup,dropoff:x.dropoff,updated_at:new Date().toISOString()}));
      const up=await sb.from("fixed_trip_templates").upsert(rows,{onConflict:"id"});
      if(up.error) console.warn("Không thể khởi tạo danh sách chuyến:",up.error.message);
    }else{
      fixedTripTemplates=[];
      localStorage.setItem("trungchuyen_fixed_trip_templates","[]");
    }
    if(typeof ensureFixedTripPlans==="function") ensureFixedTripPlans();
    // Nếu đang mở form thêm khách, cập nhật ngay lựa chọn chuyến mà không thay đổi các trường đã nhập.
    const select=document.getElementById("plan");
    if(select){
      const current=select.value;
      select.innerHTML='<option value="">-- Chọn chuyến --</option>'+fixedTripTemplates.map(x=>`<option value="${esc(x.id)}">${esc(x.time)} · ${esc(x.name)}</option>`).join("");
      select.value=fixedTripTemplates.some(x=>String(x.id)===String(current))?current:"";
    }
    if(document.querySelector(".fixed-trip-manager") && typeof tripPlanList==="function") tripPlanList();
  }catch(e){console.warn("Shared trip template sync:",e);}
  finally{fixedTripTemplateSyncBusy=false;}
}
function subscribeFixedTripTemplates(){
  if(!sb)return;
  if(fixedTripTemplateChannel){try{sb.removeChannel(fixedTripTemplateChannel)}catch(e){}}
  fixedTripTemplateChannel=sb.channel("fixed-trip-templates-live")
    .on("postgres_changes",{event:"*",schema:"public",table:"fixed_trip_templates"},async()=>{
      await loadSharedFixedTripTemplates({quiet:true});
    }).subscribe((status)=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Realtime chuyến cố định:",status);});
}

async function load(){
  let {data:{user}}=await sb.auth.getUser();
  if(!user)return login();
  // maybeSingle() tránh lỗi PGRST116 khi tài khoản Auth chưa có hồ sơ profiles.
  let {data:p,error}=await sb.from("profiles").select("*").eq("id",user.id).maybeSingle();
  if(error){
    console.error("Không đọc được profile:",error);
    alert("Không đọc được hồ sơ tài khoản: "+error.message+"\n\nKiểm tra chính sách SELECT trên public.profiles và chạy SQL sửa profile dành cho tài khoản giám sát.");
    return;
  }
  if(!p){
    console.warn("Tài khoản Auth chưa có profile:",user.id);
    alert("Tài khoản đã đăng nhập nhưng chưa có hồ sơ trong public.profiles.\n\nHãy chạy file V7.14.2_FIX_SUPERVISOR_PROFILE.sql trong Supabase SQL Editor, thay AUTH_USER_UUID bằng User UID của tài khoản giám sát, sau đó đăng nhập lại.");
    await sb.auth.signOut({scope:"local"});
    return;
  }
  // Chuẩn hóa role để mọi trình duyệt/PWA dùng cùng một nhánh giao diện.
  me={...p,role:String(p.role||"").trim().toLowerCase()};
  await refresh({initial:true});
  await loadSharedFixedTripTemplates({quiet:true});
  subscribe();
  subscribeFixedTripTemplates();
  if(me.role!=="supervisor")setTimeout(()=>syncPushSubscription(),700);
  render();
  startRealtimeClock();
  startRealtimePolling();
  if(me.role==="driver")startDriverLocation()
}
async function loadDriverRoster(force=false){
  if(!force && drivers.length && Date.now()-driversLoadedAt<60000) return;
  let loaded=false;
  try{
    const rpc=await sb.rpc("get_active_drivers");
    if(!rpc.error && Array.isArray(rpc.data)){drivers=rpc.data||[];loaded=true;}
    else if(rpc.error) console.warn("RPC get_active_drivers:",rpc.error.message);
  }catch(err){console.warn("RPC get_active_drivers exception:",err)}
  if(!loaded){
    const d=await sb.from("profiles").select("id,name,phone,active").eq("role","driver").neq("active",false).order("name");
    if(!d.error){drivers=d.data||[];loaded=true;}
    else console.warn("Không tải được danh sách tài xế:",d.error.message);
  }
  if(me?.role==="driver" && me.id && !drivers.some(d=>String(d.id)===String(me.id)))
    drivers.unshift({id:me.id,name:me.name||"Tài xế đang đăng nhập",phone:me.phone||"",active:true});
  if(loaded) driversLoadedAt=Date.now();
}

async function refresh({notify=false,initial=false}={}){
  if(refreshInFlight)return refreshInFlight;
  refreshInFlight=(async()=>{
  const before=trips||[];
  const beforeMap=new Map(before.map(t=>[String(t.id),t]));
  // Supabase trả tối đa 1.000 dòng mặc định. Tải phân trang để bộ lọc ngày
  // và danh sách điều hành/tài xế không bỏ sót các chuyến ở những trang sau.
  const pageSize=1000;
  let next=[];
  for(let from=0;;from+=pageSize){
    // Supervisor chỉ cần dữ liệu khách trong trips; tránh embed profiles bị RLS ẩn hồ sơ tài xế.
    let q=me?.role==="supervisor"
      ? sb.from("trips").select("*")
      : sb.from("trips").select("*,driver:profiles!trips_driver_id_fkey(name,phone)");
    if(me?.role==="driver") q=q.eq("driver_id",me.id);
    q=q.order("trip_date").order("pickup_time").order("id").range(from,from+pageSize-1);
    const r=await q;
    if(r.error){
      console.error("Refresh trips:",r.error);
      if(me?.role==="supervisor") supervisorDataError=r.error.message||"Không đọc được danh sách chuyến.";
      return false;
    }
    const page=r.data||[];
    next=next.concat(page);
    if(page.length<pageSize) break;
  }
  const changed=tripSignature(next)!==tripSignature(before);
  if(me?.role==="supervisor") supervisorDataError="";
  trips=next;
  lastRealtimeAt=Date.now();

  // Danh sách tài xế ít thay đổi: cache để không gọi RPC ở mỗi lần đồng bộ chuyến.
  if(me?.role!=="supervisor") await loadDriverRoster(false);

  if(notify && !initial){
    if(me?.role==="driver"){
      next.forEach(t=>{
        if(String(t.driver_id)!==String(me.id))return;
        const old=beforeMap.get(String(t.id));
        // Chuông/thông báo tài xế CHỈ phát khi khách/chuyến mới được phân công cho chính tài xế.
        if((!old || String(old.driver_id)!==String(me.id)) && String(t.status)==="assigned"){
          noticeOnce(`assign-${t.id}-${t.driver_id}`,`Bạn vừa được phân công khách ${t.name||""} · ${formatTime(t.pickup_time)}.`);
        }
      });
    }else if(me?.role==="dispatcher"){
      next.forEach(t=>{
        const old=beforeMap.get(String(t.id));
        if(!old && t.status!=="cancel") noticeOnce(`disp-new-${t.id}`,`Có khách/chuyến mới: ${t.name||"Khách"}.`);
        if(old && old.status!=="failed_pickup" && t.status==="failed_pickup") noticeOnce(`disp-fail-${t.id}`,`Tài xế báo không đón được khách ${t.name||""}.`);
      });
    }
  }
  return changed;
  })();
  try{return await refreshInFlight;}finally{refreshInFlight=null;}
}
async function refreshTripsByIds(ids,{notify=false}={}){
  const unique=[...new Set((ids||[]).filter(Boolean).map(String))];
  if(!unique.length)return false;
  let changed=false;
  for(const id of unique){
    const before=trips.find(t=>String(t.id)===id);
    // Supervisor chỉ đọc dữ liệu khách; không JOIN profiles tài xế vì RLS có thể
    // chặn quan hệ này và làm lần đồng bộ Realtime thất bại không ổn định.
    let q=(me?.role==="supervisor"
      ? sb.from("trips").select("*")
      : sb.from("trips").select("*,driver:profiles!trips_driver_id_fkey(name,phone)")).eq("id",id);
    if(me?.role==="driver")q=q.eq("driver_id",me.id);
    const r=await q.maybeSingle();
    if(r.error){console.warn("Realtime trip sync:",r.error.message);continue;}
    const fresh=r.data;
    if(!fresh){
      const oldLength=trips.length;
      trips=trips.filter(t=>String(t.id)!==id);
      changed=changed||trips.length!==oldLength;
      continue;
    }
    const index=trips.findIndex(t=>String(t.id)===id);
    if(index>=0)trips[index]=fresh;else trips.push(fresh);
    changed=true;
    if(notify&&!before){
      if(me?.role==="driver"&&String(fresh.driver_id)===String(me.id)&&fresh.status==="assigned")
        noticeOnce(`assign-${fresh.id}-${fresh.driver_id}`,`Bạn vừa được phân công khách ${fresh.name||""} · ${formatTime(fresh.pickup_time)}.`);
      if(me?.role==="dispatcher"&&fresh.status!=="cancel")
        noticeOnce(`disp-new-${fresh.id}`,`Có khách/chuyến mới: ${fresh.name||"Khách"}.`);
    }
    if(notify&&before&&before.status!=="failed_pickup"&&fresh.status==="failed_pickup"&&me?.role==="dispatcher")
      noticeOnce(`disp-fail-${fresh.id}`,`Tài xế báo không đón được khách ${fresh.name||""}.`);
  }
  if(changed){
    trips.sort((a,b)=>String(a.trip_date||"").localeCompare(String(b.trip_date||""))||String(a.pickup_time||"").localeCompare(String(b.pickup_time||""))||String(a.id).localeCompare(String(b.id)));
    lastRealtimeAt=Date.now();
  }
  return changed;
}
function queueLiveRefresh(notify=true,tripId=null){
  window._tcPendingNotify=window._tcPendingNotify||!!notify;
  window._tcPendingTripIds=window._tcPendingTripIds||new Set();
  if(tripId)window._tcPendingTripIds.add(String(tripId));
  if(window._tcRefreshQueued)return;
  window._tcRefreshQueued=true;
  setTimeout(async()=>{
    window._tcRefreshQueued=false;
    const n=!!window._tcPendingNotify;
    const ids=[...(window._tcPendingTripIds||[])];
    window._tcPendingNotify=false;
    window._tcPendingTripIds=new Set();
    // Khi có ID từ Realtime, chỉ đọc đúng các chuyến thay đổi; không tải lại cả bảng.
    const changed=ids.length?await refreshTripsByIds(ids,{notify:n}):await refresh({notify:n});
    if(changed){
      const content=document.getElementById("content");
      const isEditingTrip=!!content?.querySelector(".booking-form-card");
      const isCargoView=!!content?.querySelector(".cargo-mobile-page");
      if(isEditingTrip||isCargoView)return;
      if(me?.role==="dispatcher"&&document.querySelector(".dispatcher-dashboard"))renderDispatcherResults(true);
      else render();
    }
  },900);
}
function subscribe(){
  window._tcRealtimeConnected=false;
  if(window._tcChannel){
    try{sb.removeChannel(window._tcChannel)}catch(e){}
  }
  window._tcChannel=sb.channel("trips-live-v724")
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"trips"},async(payload)=>{
      if(me?.role==="dispatcher"){
        const row=payload?.new||{};
        if(row.created_by && String(row.created_by)!==String(me.id)){
          const d=drivers.find(x=>String(x.id)===String(row.created_by));
          noticeOnce(`new-customer-${row.id}`,`${d?driverDisplayName(d):"Tài xế"} vừa thêm khách ${row.name||"Khách"} · ${formatTime(row.pickup_time)}.`);
        }
      }
      queueLiveRefresh(false,payload?.new?.id);
    })
    .on("postgres_changes",{event:"UPDATE",schema:"public",table:"trips"},payload=>queueLiveRefresh(true,payload?.new?.id))
    .on("postgres_changes",{event:"DELETE",schema:"public",table:"trips"},payload=>queueLiveRefresh(true,payload?.old?.id))
    // Đồng bộ đơn hàng giữa điều hành và tài xế ngay khi INSERT/UPDATE/DELETE.
    .on("postgres_changes",{event:"*",schema:"public",table:"delivery_orders"},(payload)=>{
      lastRealtimeAt=Date.now();
      const row=payload?.new||payload?.old||{};
      if(me?.role==="dispatcher" && payload?.eventType==="INSERT" && row.created_by && String(row.created_by)!==String(me.id)){
        noticeOnce(`delivery-order-${row.id}`,`Tài xế vừa tạo đơn hàng${row.sender_location?` · ${row.sender_location}`:""}${row.receiver_location?` → ${row.receiver_location}`:""}.`);
      }
      if(document.querySelector(".cargo-mobile-page")){
        if(window._deliveryRealtimeRefreshTimer)clearTimeout(window._deliveryRealtimeRefreshTimer);
        window._deliveryRealtimeRefreshTimer=setTimeout(()=>deliveryOrders({quiet:true}),250);
      }
    })
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"status_history"},async(payload)=>{
      const row=payload?.new||{};
      if(me?.role==="dispatcher" && row.user_id && String(row.user_id)!==String(me.id)){
        let t=trips.find(x=>String(x.id)===String(row.trip_id));
        if(!t&&row.trip_id){const q=await sb.from("trips").select("id,name,phone,pickup,dropoff,pickup_time,trip_date,driver_id,status").eq("id",row.trip_id).maybeSingle();t=q.data||null;}
        const d=drivers.find(x=>String(x.id)===String(row.user_id));
        const who=d?driverDisplayName(d):"Tài xế";
        // Lấy thông tin khách trực tiếp nếu cache chưa có tên đầy đủ.
        if(!t || !String(t.name||"").trim() || /^khách$/i.test(String(t.name||"").trim())){
          const {data:fresh}=await sb.from("trips").select("id,name,phone,pickup,dropoff").eq("id",row.trip_id).maybeSingle();
          if(fresh)t={...(t||{}),...fresh};
        }
        const rawName=String(t?.name||"").trim();
        const customerLabel=rawName && !/^khách$/i.test(rawName) ? rawName : (String(t?.phone||"").trim() || (t?.pickup?`tại ${t.pickup}`:"khách"));
        const map={received:"đã nhận khách",arrived:"đã đến điểm đón",picked:"đã đón khách",done:"đã trả khách",cancel:"đã hủy khách",failed_pickup:"báo không đón được khách"};
        if(map[row.status]){
          // Với sự kiện đã đón, hiển thị điểm đón thay vì tên khách.
          const pickupLabel=String(t?.pickup||"").trim();
          const detail=row.status==="picked"
            ? (pickupLabel ? ` tại ${pickupLabel}` : ` ${customerLabel}`)
            : (["received","arrived","done","cancel","failed_pickup"].includes(row.status) ? ` ${customerLabel}` : "");
          noticeOnce(`driver-action-${row.id}`,`${who} ${map[row.status]}${detail}.`);
        }
      }

      // Tài xế nhận thông báo khi ĐIỀU HÀNH thay đổi trạng thái khách.
      if(me?.role==="driver" && row.user_id && String(row.user_id)!==String(me.id)){
        let t=trips.find(x=>String(x.id)===String(row.trip_id));
        if(!t&&row.trip_id){const q=await sb.from("trips").select("id,name,phone,pickup,dropoff,pickup_time,trip_date,driver_id,status").eq("id",row.trip_id).maybeSingle();t=q.data||null;}
        if(t && String(t.driver_id)===String(me.id)){
          const map={
            assigned:"vừa phân công khách cho bạn",
            received:"đã cập nhật khách thành Đã nhận",
            arrived:"đã cập nhật khách thành Đã đến điểm đón",
            picked:"đã cập nhật khách thành Đã đón",
            done:"đã cập nhật khách thành Đã trả",
            cancel:"đã hủy khách",
            failed_pickup:"đã cập nhật khách thành Không đón được"
          };
          const text=map[row.status];
          if(text)noticeOnce(`dispatcher-action-${row.id}`,`Điều hành ${text}${t?.name?` ${t.name}`:""}.`);
        }
      }
      queueLiveRefresh(false,row.trip_id);
    })
    .on("postgres_changes",{event:"*",schema:"public",table:"profiles"},async()=>{
      driversLoadedAt=0;await loadDriverRoster(true);
      if(me?.role==="dispatcher"&&document.querySelector(".dispatcher-dashboard"))renderDispatcherResults(true);
    })
    .on("postgres_changes",{event:"*",schema:"public",table:"driver_locations"},()=>{
      if(me?.role!=="dispatcher"||!document.getElementById("driverMap"))return;
      if(window._driverLocationRefreshTimer)clearTimeout(window._driverLocationRefreshTimer);
      window._driverLocationRefreshTimer=setTimeout(async()=>{
        await loadDriverLocations();
        if(!document.getElementById("driverMap"))return;
        if(window.vietmapgl&&vietmapMapInstance)updateDriverMapMarkers(false);
        else if(vietmapLeafletMap)updateDriverMapLeafletMarkers(false);
      },1800);
    })
    .on("postgres_changes",{event:"*",schema:"public",table:"customer_profiles"},()=>{})
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"trip_failures"},async(payload)=>{
      if(me?.role==="dispatcher"){
        const row=payload?.new||{};
        const t=trips.find(x=>String(x.id)===String(row.trip_id));
        const d=drivers.find(x=>String(x.id)===String(row.driver_id));
        const who=d?driverDisplayName(d):"Tài xế";
        const reason=row.reason||"Không rõ lý do";
        noticeOnce(`failure-${row.trip_id}-${row.id||Date.now()}`,`${who} báo KHÔNG ĐÓN được khách${t?.name?` ${t.name}`:""}: ${reason}`);
        queueLiveRefresh(false,row.trip_id);
      }
    })
    .subscribe((status, err)=>{
      console.log("Realtime channel:",status,err||"");
      if(status==="SUBSCRIBED"){
        lastRealtimeAt=Date.now();
        window._tcRealtimeConnected=true;
      }else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status)){
        window._tcRealtimeConnected=false;
        // Polling remains as fallback; retry Realtime after a short delay.
        if(window._tcRealtimeRetryTimer)clearTimeout(window._tcRealtimeRetryTimer);
        window._tcRealtimeRetryTimer=setTimeout(()=>{
          if(sb && me && !window._tcRealtimeConnected) subscribe();
        },4000);
      }
    });
}
function startRealtimePolling(){
  if(realtimePollTimer)clearInterval(realtimePollTimer);
  // Realtime là kênh đồng bộ chính. Chỉ tải dự phòng khi Realtime mất kết nối,
  // tránh đọc toàn bộ bảng trips mỗi 10 giây trên từng điện thoại.
  realtimePollTimer=setInterval(async()=>{
    if(!sb||!me||document.visibilityState!="visible")return;
    if(window._tcRealtimeConnected)return;
    const changed=await refresh({notify:true});
    if(!changed)return;
    const content=document.getElementById("content");
    const isEditingTrip=!!content?.querySelector(".booking-form-card");
    const isCargoView=!!content?.querySelector(".cargo-mobile-page");
    if(isEditingTrip||isCargoView)return;
    if(me?.role==="dispatcher"&&document.querySelector(".dispatcher-dashboard"))renderDispatcherResults(true);
    else render();
  },60000);
  if(!window._tcVisibilityRefreshBound){
    window._tcVisibilityRefreshBound=true;
    document.addEventListener("visibilitychange",()=>{
      // Đồng bộ bù một lần khi quay lại tab để không bỏ lỡ sự kiện lúc thiết bị ngủ.
      if(document.visibilityState==="visible")queueLiveRefresh(false);
    });
  }
}
async function logout(){
  if(!confirm("Bạn có chắc muốn đăng xuất không?")) return;
  try{
    if(sb?.auth) await sb.auth.signOut({scope:"local"});
  }catch(err){
    console.warn("Supabase signOut failed; clearing local session:",err);
  }
  // Chỉ xóa session đăng nhập của Supabase; giữ nguyên cấu hình kết nối.
  try{
    const projectRef = new URL(window.SUPABASE_URL || localStorage.getItem("SUPABASE_URL")).hostname.split(".")[0];
    for(const key of Object.keys(localStorage)){
      if(key.startsWith(`sb-${projectRef}-"` ) || key.startsWith(`sb-${projectRef}-`)) localStorage.removeItem(key);
    }
  }catch(err){ console.warn("Could not clear local auth storage:",err); }
  me=null;
  trips=[];
  drivers=[];
  driverNoticeCount=0;
  if(realtimePollTimer){ clearInterval(realtimePollTimer); realtimePollTimer=null; }
  try{ if(typeof realtimeChannel!=="undefined" && realtimeChannel) sb.removeChannel(realtimeChannel); }catch(err){}
  login();
}


// V7.14.1 - Giao diện tài khoản Giám sát (chỉ đọc)
let supervisorDate = "";
let supervisorTab = "trips";
let supervisorSelectedTripKey = "";
let supervisorDataError = "";
function supervisorTripGroups(date){
  const rows=(trips||[]).filter(t=>String(t.trip_date||"")===String(date||"") && String(t.status||"")!=="cancel");
  const groups=new Map();
  rows.forEach(t=>{
    const key=String(t.trip_plan_key||`${formatTime(t.pickup_time)}¦${t.dropoff||""}`);
    if(!groups.has(key))groups.set(key,{key,date:t.trip_date,time:formatTime(t.pickup_time),dropoff:t.dropoff||"",pickup:t.pickup||"",rows:[],passengers:0});
    const g=groups.get(key);g.rows.push(t);g.passengers+=(Number(t.passenger_count)||1);
    if(!g.pickup&&t.pickup)g.pickup=t.pickup;
  });
  return [...groups.values()].sort((a,b)=>a.time.localeCompare(b.time));
}
function supervisorSetTab(tab){
  supervisorTab=tab;supervisorSelectedTripKey="";renderSupervisorShell();
}
function supervisorSetDate(value){
  supervisorDate=value||todayISO();supervisorSelectedTripKey="";renderSupervisorShell();
}
function supervisorOpenTrip(key){supervisorSelectedTripKey=key;renderSupervisorShell();}
function supervisorBack(){supervisorSelectedTripKey="";renderSupervisorShell();}
function supervisorTripLabel(g){
  const route=String(g.dropoff||"").toLowerCase();
  if(route.includes("hà nội")||route.includes("giáp bát"))return "Đi Hà Nội";
  if(route.includes("thanh hóa")||route.includes("thanh hoa"))return "Về Thanh Hóa";
  return g.dropoff||"Chưa xác định tuyến";
}
function renderSupervisorShell(){
  const appHost=$("app"); if(!appHost)return;
  if(!supervisorDate)supervisorDate=todayISO();
  appHost.innerHTML=`<div class="sv-app">
    <header class="sv-header"><div class="sv-brand"><span>🚐</span><b>Nhà Xe Cương Lĩnh</b></div><div class="sv-head-title">Giám sát chuyến</div><div class="sv-user">👁️ ${esc(me?.name||"Giám sát")} <small>Chỉ xem dữ liệu</small></div></header>
    <main class="sv-main" id="content"></main>
    <nav class="sv-bottom-nav">
      <button class="${supervisorTab==="trips"?"active":""}" onclick="supervisorSetTab('trips')"><span>🚐</span><small>Giám sát chuyến</small></button>
      <button class="${supervisorTab==="history"?"active":""}" onclick="supervisorSetTab('history')"><span>🗓️</span><small>Lịch sử</small></button>
      <button class="${supervisorTab==="info"?"active":""}" onclick="supervisorSetTab('info')"><span>ⓘ</span><small>Thông tin</small></button>
    </nav>
  </div>`;
  supervisorRenderContent();
}
function supervisorRenderContent(){
  const host=$("content");if(!host)return;
  if(supervisorTab==="info"){
    host.innerHTML=`<section class="sv-page"><h2>Thông tin tài khoản</h2><div class="sv-info-card"><div class="sv-avatar">👤</div><h3>${esc(me?.name||"Giám sát")}</h3><p>${esc(me?.phone||"")}</p><span class="sv-readonly">Tài khoản chỉ có quyền xem</span></div><div class="sv-info-card"><b>Quyền truy cập</b><p>• Xem chuyến và số lượng khách theo ngày</p><p>• Xem tên, số điện thoại và điểm đón</p><p>• Gọi điện cho khách</p><p>• Không được thêm, sửa, xóa hoặc phân công chuyến</p></div><button class="sv-logout" onclick="logout()">Đăng xuất</button></section>`;
    return;
  }
  const groups=supervisorTripGroups(supervisorDate);
  const pax=groups.reduce((n,g)=>n+g.passengers,0);
  const selected=groups.find(g=>g.key===supervisorSelectedTripKey);
  const heading=supervisorTab==="history"?"Lịch sử chuyến":"Giám sát chuyến";
  let detail="";
  if(selected){
    detail=`<button class="sv-back" onclick="supervisorBack()">‹ Quay lại danh sách</button>
      <div class="sv-trip-detail-head"><div><small>${formatDateVN(selected.date)} · ${esc(selected.time)}</small><h2>${esc(supervisorTripLabel(selected))}</h2></div><strong>${selected.passengers} khách</strong></div>
      <h3 class="sv-section-title">Danh sách khách</h3>
      ${selected.rows.map((t,i)=>`<article class="sv-customer"><div class="sv-customer-top"><b>${i+1}. ${esc(t.name||"Khách")}</b><strong>${Number(t.passenger_count)||1} khách</strong></div>
        <a class="sv-phone" href="tel:${esc(String(t.phone||"").replace(/[^\d+]/g,""))}">📞 ${esc(t.phone||"Chưa có số điện thoại")} <span>Gọi</span></a>
        <div class="sv-pickup">📍 ${esc(t.pickup||"Chưa có điểm đón")}</div>
      </article>`).join("")}`;
  }else{
    detail=groups.length?groups.map(g=>`<button class="sv-trip-card" onclick="supervisorOpenTrip(${JSON.stringify(g.key).replace(/"/g,'&quot;')})">
      <span class="sv-trip-time">${esc(g.time)}</span><span class="sv-trip-main"><b>${esc(supervisorTripLabel(g))}</b><small>${g.rows.length} lượt khách · ${g.passengers} khách</small></span><span class="sv-trip-arrow">›</span>
    </button>`).join(""):`<div class="sv-empty">Không có chuyến nào trong ngày này.</div>`;
  }
  host.innerHTML=`<section class="sv-page">
    <div class="sv-title-row"><div><h1>${heading}</h1><p>Theo dõi chuyến và thông tin khách theo ngày</p></div><span class="sv-live">● Trực tuyến</span></div>
    <label class="sv-date-label">Chọn ngày theo dõi</label><input class="sv-date" type="date" value="${esc(supervisorDate)}" onchange="supervisorSetDate(this.value)">
    ${supervisorDataError?`<div class="sv-empty sv-error">Không tải được dữ liệu: ${esc(supervisorDataError)}. Vui lòng kiểm tra quyền SELECT trên Supabase.</div>`:""}
    ${!selected?`<div class="sv-summary"><div><b>${groups.length}</b><small>Tổng chuyến</small></div><div><b>${pax}</b><small>Tổng khách</small></div></div>`:""}
    ${selected?"":`<h3 class="sv-section-title">Danh sách chuyến <span>${groups.length} chuyến</span></h3>`}
    <div class="sv-trip-list">${detail}</div>
    <div class="sv-sync-note">Dữ liệu tự động đồng bộ · Chế độ chỉ xem</div>
  </section>`;
}

function render(){if(me?.role==="supervisor")return renderSupervisorShell();document.getElementById("app").innerHTML=`<div class="layout"><aside class="side"><div class="brand">🚐 Trung Chuyển</div><button onclick="dashboard()">🏠 ${me.role==="dispatcher"?"Tổng quan":"Việc hôm nay"}</button>${me.role==="dispatcher"?`<button onclick="addTrip()">＋ Thêm khách</button><button onclick="deliveryOrders()">📦 Đơn gửi/nhận</button><button onclick="tripPlanList()">🚌 Quản lý chuyến</button><button onclick="historyList()">🕘 Lịch sử đón/trả</button><button onclick="customerReport()">📊 Báo cáo khách hàng</button><button onclick="driverMap()">🗺️ Bản đồ tài xế</button><button onclick="driverList()">🚐 Lái xe</button><button onclick="staffList()">👥 Nhân viên</button>` :(` <button onclick="addTrip()">＋ Thêm khách</button><button onclick="deliveryOrders()">📦 Hàng hóa</button>`)}<button onclick="logout()">↩ Đăng xuất</button></aside><main class="main"><div class="top"><h2>${me.role==="dispatcher"?"Điều hành":"Công việc của tôi"}</h2><div class="top-right"><span class="realtime-indicator" id="realtimeIndicator">🟢 Đồng bộ</span>${me.role==="driver"?`<button class="notification-btn" onclick="clearDriverNoticeCount()">🔔 <span id="driverNoticeBadge">${driverNoticeCount}</span></button>`:""}<button class="push-enable-btn" onclick="enablePushNotifications()">🔔 Bật thông báo khóa màn hình</button><b>${esc(me.name)}</b></div></div><div id="realtimeNoticeHost" class="realtime-toast-host"></div><div id="gpsStatus" class="gps-status"></div><div id="content"></div></main>${me.role==="driver"?`<nav class="driver-bottom-nav" aria-label="Điều hướng tài xế"><button class="active" onclick="dashboard()"><span>🏠</span><small>Công việc</small></button><button onclick="deliveryOrders()"><span>📦</span><small>Hàng hóa</small></button><button onclick="requestDriverLocation()"><span>📍</span><small>Vị trí</small></button><button onclick="logout()"><span>↩</span><small>Đăng xuất</small></button></nav>`:""}</div>`;if(me.role==="driver"){setTimeout(()=>{const el=document.getElementById("gpsStatus");if(el){el.innerHTML=`<button class="btn ghost" onclick="requestDriverLocation()">📍 Bật/Cập nhật vị trí</button> <span id="gpsText">${gpsStatusText()}</span>`}},0)}dashboard()}
let dashboardGroup="wait"; // Nhóm chờ phân công gồm cả wait và assigned cho đến khi tài xế nhận khách.
let dashboardSearch="";
let dashboardDate="";
let driverWorkDate="";
let tripPlans=JSON.parse(localStorage.getItem("trungchuyen_trip_plans")||"[]");
function saveTripPlans(){localStorage.setItem("trungchuyen_trip_plans",JSON.stringify(tripPlans));}
function tripPlanKey(x){
  // Khóa nghiệp vụ ổn định: ngày + ID chuyến. Không phụ thuộc tuyến để khi sửa tuyến,
  // khách cũ vẫn liên kết đúng chuyến. Hỗ trợ khóa cũ để tương thích dữ liệu V7.2.x.
  if(x?.id!==undefined&&x?.id!==null&&x.id!=="")return [x.date||"","plan",x.id].join("¦");
  return [x?.date||"",x?.time||"",x?.pickup||"",x?.dropoff||""].join("¦");
}
function legacyTripPlanKey(x){return [x?.date||"",x?.time||"",x?.pickup||"",x?.dropoff||""].join("¦");}
function nowVNParts(){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const o={};parts.forEach(x=>o[x.type]=x.value);
  return o;
}
function todayISO(){const d=nowVNParts();return `${d.year}-${d.month}-${d.day}`;}
function currentTimeHHMM(){const d=nowVNParts();return `${d.hour}:${d.minute}`;}
// V7.6.0: Mở chi tiết từng chuyến đúng 75 phút trước giờ chạy (giờ Việt Nam).
// Chỉ tác động hiển thị, tuyệt đối không cập nhật status hoặc dữ liệu chuyến.
function tripRevealInfo(t){
  const date=String(t?.trip_date||"");
  const time=String(t?.pickup_time||"").slice(0,5);
  const m=time.match(/^(\d{1,2}):(\d{2})$/);
  if(!date||!m)return {revealed:true,at:""};
  const total=Number(m[1])*60+Number(m[2])-75;
  const revealDate=new Date(`${date}T00:00:00Z`);
  if(Number.isNaN(revealDate.getTime()))return {revealed:true,at:""};
  revealDate.setUTCMinutes(total);
  const ry=revealDate.getUTCFullYear(),rm=String(revealDate.getUTCMonth()+1).padStart(2,"0"),rd=String(revealDate.getUTCDate()).padStart(2,"0");
  const revealDay=`${ry}-${rm}-${rd}`;
  const revealTime=`${String(revealDate.getUTCHours()).padStart(2,"0")}:${String(revealDate.getUTCMinutes()).padStart(2,"0")}`;
  const now=nowVNParts(),today=`${now.year}-${now.month}-${now.day}`,clock=`${now.hour}:${now.minute}`;
  const revealed=`${today} ${clock}`>=`${revealDay} ${revealTime}`;
  return {revealed,at:`${revealDay} ${revealTime}`};
}
function tripRevealClass(t){return tripRevealInfo(t).revealed?"":" trip-privacy-locked";}
function plannedTripsForDate(date){return tripPlans.filter(x=>x.date===date).sort((a,b)=>String(a.time).localeCompare(String(b.time)));}
function activePlanForDate(date){
  const now=currentTimeHHMM();
  const ps=fixedTripTemplates.filter(x=>x).sort((a,b)=>String(a.time).slice(0,5).localeCompare(String(b.time).slice(0,5)));
  const next=ps.find(x=>String(x.time).slice(0,5)>=now)||null;
  if(!next)return null;
  return {...next,date,key:tripPlanKey({date,id:next.id})};
}
function resolveTemplateForTrip(t){
  const date=t?.trip_date||"", time=formatTime(t?.pickup_time);
  if(t?.trip_plan_key){
    const stable=tripPlans.find(x=>x.key===t.trip_plan_key);
    if(stable){
      const current=fixedTripTemplates.find(x=>String(x.id)===String(stable.id));
      if(current)return {...current,date,key:tripPlanKey({date,id:current.id})};
    }
    const parts=String(t.trip_plan_key).split("¦");
    if(parts[0]===date&&parts[1]==="plan"&&parts[2]){
      const current=fixedTripTemplates.find(x=>String(x.id)===String(parts[2]));
      if(current)return {...current,date,key:tripPlanKey({date,id:current.id})};
    }
  }
  const byDateTime=fixedTripTemplates.find(x=>x.time===time);
  if(byDateTime)return {...byDateTime,date,key:tripPlanKey({date,id:byDateTime.id})};
  return null;
}
function getTripPlanForCustomer(t){return resolveTemplateForTrip(t);}


let dashboardClockTimer=null;
let notificationTimer=null;
let audioCtx=null;
let locationWatchId=null;
let historyDriverFilter="";
let driverPickupSearch="",driverPickupDriverFilter="",driverPickupTripFilter="";
let geoTimers={};
const MAPBOX_ACCESS_TOKEN = window.MAPBOX_ACCESS_TOKEN || localStorage.getItem("MAPBOX_ACCESS_TOKEN") || "";
// VIETMAP: tìm địa chỉ, bản đồ nền và routing ưu tiên dữ liệu Việt Nam.
const VIETMAP_API_KEY = window.VIETMAP_API_KEY || localStorage.getItem("VIETMAP_API_KEY") || "";
const VIETMAP_AUTOCOMPLETE_URL = "https://maps.vietmap.vn/api/autocomplete/v4";
const VIETMAP_PLACE_URL = "https://maps.vietmap.vn/api/place/v4";
const VIETMAP_ROUTE_URL = "https://maps.vietmap.vn/api/route/v4";
const VIETMAP_STYLE_URL = "https://maps.vietmap.vn/maps/styles/tm/style.json";
let vietmapScriptPromise=null;
let vietmapMapInstance=null;
let vietmapDriverMarkers={};
let vietmapRouteLayer=null;
let vietmapLeafletMap=null;
let vietmapLeafletMarkers={};
let vietmapLeafletLayer=null;

function loadVietMapGL(){
  if(window.vietmapgl)return Promise.resolve(window.vietmapgl);
  if(vietmapScriptPromise)return vietmapScriptPromise;
  if(!VIETMAP_API_KEY)return Promise.reject(new Error("Chưa cấu hình VIETMAP_API_KEY"));
  vietmapScriptPromise=new Promise((resolve,reject)=>{
    const cssId="vietmap-gl-css";
    if(!document.getElementById(cssId)){
      const css=document.createElement("link");
      css.id=cssId;css.rel="stylesheet";
      css.href="https://unpkg.com/@vietmap/vietmap-gl-js/dist/vietmap-gl.css";
      document.head.appendChild(css);
    }
    const script=document.createElement("script");
    script.src="https://unpkg.com/@vietmap/vietmap-gl-js/dist/vietmap-gl.js";
    script.async=true;
    script.onload=()=>window.vietmapgl?resolve(window.vietmapgl):reject(new Error("VIETMAP GL JS đã tải nhưng không tạo được vietmapgl."));
    script.onerror=()=>reject(new Error("Không tải được VIETMAP Web SDK."));
    document.head.appendChild(script);
  }).catch(err=>{vietmapScriptPromise=null;throw err;});
  return vietmapScriptPromise;
}

function loadLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  return new Promise((resolve,reject)=>{
    const cssId="leaflet-css";
    if(!document.getElementById(cssId)){
      const css=document.createElement("link");css.id=cssId;css.rel="stylesheet";
      css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";document.head.appendChild(css);
    }
    const script=document.createElement("script");script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";script.async=true;
    script.onload=()=>window.L?resolve(window.L):reject(new Error("Không tải được Leaflet."));
    script.onerror=()=>reject(new Error("Không tải được thư viện bản đồ dự phòng."));
    document.head.appendChild(script);
  });
}

async function renderDriverMapLeaflet(){
  const L=await loadLeaflet();
  if(vietmapLeafletMap)try{vietmapLeafletMap.remove()}catch(e){}
  vietmapLeafletMap=L.map('driverMap').setView([21.0285,105.8542],9);
  vietmapLeafletLayer=L.tileLayer(`https://maps.vietmap.vn/maps/tiles/st/{z}/{x}/{y}.png?apikey=${encodeURIComponent(VIETMAP_API_KEY)}`,{maxZoom:20,attribution:'© VIETMAP'}).addTo(vietmapLeafletMap);
  vietmapLeafletMarkers={};
  await updateDriverMapLeafletMarkers(true);
}

async function updateDriverMapLeafletMarkers(fit){
  if(!vietmapLeafletMap||!window.L)return;
  const L=window.L;
  const rows=drivers.map(d=>{const p=driverLocations.find(x=>x.driver_id===d.id);return {d,p,trips:currentDriverTrips(d.id)}}).filter(x=>x.p&&Number.isFinite(+x.p.latitude)&&Number.isFinite(+x.p.longitude));
  const bounds=[];
  rows.forEach(x=>{
    const id=String(x.d.id),lat=+x.p.latitude,lng=+x.p.longitude;bounds.push([lat,lng]);
    const [icon,state]=driverPresence(x.p);
    const html=`<b>${esc(driverDisplayName(x.d))}</b> ${icon}<br>🚐 ${state}<br>🚌 ${x.trips.length?x.trips.map(t=>esc(formatTime(t.pickup_time)+' · '+(t.pickup||''))).join('<br>'):'Không có chuyến đang chạy'}<br>👥 ${x.trips.reduce((n,t)=>n+(+t.passenger_count||0),0)} khách`;
    if(!vietmapLeafletMarkers[id])vietmapLeafletMarkers[id]=L.marker([lat,lng]).addTo(vietmapLeafletMap);
    else vietmapLeafletMarkers[id].setLatLng([lat,lng]);
    vietmapLeafletMarkers[id].bindPopup(html);
  });
  Object.keys(vietmapLeafletMarkers).forEach(id=>{if(!rows.some(x=>String(x.d.id)===id)){vietmapLeafletMap.removeLayer(vietmapLeafletMarkers[id]);delete vietmapLeafletMarkers[id]}});
  const list=$("driverMapList");if(list)list.innerHTML=rows.map(x=>{const [icon,state]=driverPresence(x.p),count=x.trips.reduce((n,t)=>n+(+t.passenger_count||0),0);return `<div class="driver-map-row"><b>${icon} ${esc(driverDisplayName(x.d))}</b><span>${state}</span><span>🚌 ${x.trips.length?x.trips.map(t=>formatTime(t.pickup_time)).join(', '):'Không có chuyến'}</span><span>👥 ${count}</span></div>`}).join('')||'<p class="muted">Chưa có tài xế gửi vị trí.</p>';
  if(fit&&bounds.length)bounds.length===1?vietmapLeafletMap.setView(bounds[0],15):vietmapLeafletMap.fitBounds(bounds,{padding:[30,30]});
}

const MAPBOX_SEARCH_URL = "https://api.mapbox.com/search/searchbox/v1/suggest";
const MAPBOX_RETRIEVE_URL = "https://api.mapbox.com/search/searchbox/v1/retrieve/";
const MAPBOX_GEOCODE_URL = "https://api.mapbox.com/search/geocode/v6/forward";
const PHOTON_API_URL = window.PHOTON_API_URL || localStorage.getItem("PHOTON_API_URL") || "https://photon.komoot.io/api/";
const PHOTON_BBOX_VN_NORTH = "104.75,19.55,106.25,21.45";
const geoCache = new Map();
const mapboxSessionTokens = {};
let mapboxLoaderPromise=null;
function mapboxSession(field){return mapboxSessionTokens[field]||(mapboxSessionTokens[field]=crypto.randomUUID ? crypto.randomUUID() : (`${Date.now()}-${Math.random()}`).replace(".",""));}
function mapboxArea(text){
  const q=String(text||"").toLowerCase();
  const hn=/hà nội|ha noi|hanoi|cầu giấy|cau giay|đống đa|dong da|hoàn kiếm|hoan kiem|tây hồ|tay ho|nam từ liêm|nam tu liem|bắc từ liêm|bac tu liem/.test(q);
  const th=/thanh hóa|thanh hoá|thanh hoa|hoằng|hoang|bỉm sơn|bim son|sầm sơn|sam son|hậu lộc|hau loc|nga sơn|ngason|tĩnh gia|tinh gia|nghi sơn|như thanh|nhu thanh|triệu sơn|trieu son|thiệu hóa|thieu hoa/.test(q);
  if(hn&&!th)return {bbox:"105.25,20.65,106.05,21.45",proximity:"105.8542,21.0285"};
  if(th&&!hn)return {bbox:"104.75,19.55,106.25,20.75",proximity:"105.7852,19.8067"};
  return {bbox:"104.75,19.55,106.25,21.45",proximity:"105.82,20.45"};
}
function photonLabel(f){const p=f?.properties||{},c=f?.geometry?.coordinates||[];const parts=[p.name,p.street,p.housenumber,p.suburb,p.district,p.city,p.county,p.state,p.postcode,p.country].filter(Boolean);return {lat:Number(c[1]),lng:Number(c[0]),label:[...new Set(parts)].join(", "),source:"photon"};}
function rankGeo(items,text){
  const q=String(text||"").toLowerCase();const wantsHN=/hà nội|ha noi|hanoi/.test(q);const wantsTH=/thanh hóa|thanh hoá|thanh hoa|hoằng|hoang|bỉm sơn|bim son|sầm sơn|sam son/.test(q);
  return items.map((x,i)=>{const l=String(x.label||"").toLowerCase();let score=0;const inHN=/hà nội|ha noi/.test(l),inTH=/thanh hóa|thanh hoá|thanh hoa|hoằng|hoang|bỉm sơn|bim son|sầm sơn|sam son/.test(l);if(wantsHN&&inHN)score+=220;if(wantsTH&&inTH)score+=220;if(!wantsHN&&!wantsTH){if(inHN)score+=70;if(inTH)score+=80;}return {...x,_score:score-i*.01};}).sort((a,b)=>b._score-a._score).slice(0,8).map(({_score,...x})=>x);
}
function chooseGeo(field,lat,lng,label){const input=$(field);if(input)input.value=label||input.value;const a=$(field+"Lat"),b=$(field+"Lng");if(a)a.value=lat||"";if(b)b.value=lng||"";const box=$(field+"Suggestions");if(box){box.innerHTML=`<div class="geo-selected">✓ Đã chọn địa chỉ: <b>${esc(label||input?.value||"")}</b></div>`;setTimeout(()=>box.classList.remove("show"),1800);}if(window.bookingMapSelect)window.bookingMapSelect(field,lat,lng,label);}
async function loadMapbox(){
  if(window.mapboxgl)return window.mapboxgl;
  if(!MAPBOX_ACCESS_TOKEN)return null;
  if(mapboxLoaderPromise)return mapboxLoaderPromise;
  mapboxLoaderPromise=new Promise((resolve,reject)=>{
    if(!document.getElementById("mapbox-gl-css")){const l=document.createElement("link");l.id="mapbox-gl-css";l.rel="stylesheet";l.href="https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.css";document.head.appendChild(l);}
    const sc=document.createElement("script");sc.src="https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.js";sc.async=true;sc.onload=()=>resolve(window.mapboxgl);sc.onerror=reject;document.head.appendChild(sc);
  });
  try{return await mapboxLoaderPromise}catch(e){mapboxLoaderPromise=null;return null;}
}
async function mapboxSuggest(field,text){
  const area=mapboxArea(text);const token=mapboxSession(field);
  const u=new URL(MAPBOX_SEARCH_URL);u.searchParams.set("q",text);u.searchParams.set("language","vi");u.searchParams.set("limit","8");u.searchParams.set("country","VN");u.searchParams.set("session_token",token);u.searchParams.set("bbox",area.bbox);u.searchParams.set("proximity",area.proximity);u.searchParams.set("types","address,street,place,locality,neighborhood,poi");u.searchParams.set("access_token",MAPBOX_ACCESS_TOKEN);
  const r=await fetch(u);if(!r.ok)throw Error("Mapbox Suggest HTTP "+r.status);const j=await r.json();
  return (j.suggestions||[]).map(x=>({id:x.mapbox_id,label:[x.name,x.full_address||x.place_formatted].filter(Boolean).join(", "),source:"mapbox",mapbox_id:x.mapbox_id}));
}
async function mapboxRetrieve(field,item){
  const token=mapboxSession(field);const r=await fetch(MAPBOX_RETRIEVE_URL+encodeURIComponent(item.mapbox_id)+`?session_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(MAPBOX_ACCESS_TOKEN)}`);if(!r.ok)throw Error("Mapbox Retrieve HTTP "+r.status);const j=await r.json();const f=j.features?.[0];if(!f)throw Error("Không có dữ liệu địa chỉ");const c=f.geometry?.coordinates||[];return {lat:Number(c[1]),lng:Number(c[0]),label:f.properties?.full_address||f.properties?.place_formatted||f.properties?.name||item.label};
}
async function photonQuery(text,lat,lon,zoom=11){const params=new URLSearchParams({q:text,lat:String(lat),lon:String(lon),zoom:String(zoom),limit:'8',lang:'vi',dedupe:'1',bbox:PHOTON_BBOX_VN_NORTH});const r=await fetch(PHOTON_API_URL+'?'+params.toString(),{headers:{Accept:'application/json'}});if(!r.ok)throw Error('Photon HTTP '+r.status);const j=await r.json();return Array.isArray(j.features)?j.features.map(photonLabel).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lng)&&x.label):[];}
async function vietmapAutocomplete(text,focus){
  if(!VIETMAP_API_KEY) throw Error("Chưa cấu hình VIETMAP_API_KEY");
  const u=new URL(VIETMAP_AUTOCOMPLETE_URL);
  u.searchParams.set("apikey",VIETMAP_API_KEY);
  u.searchParams.set("text",text);
  u.searchParams.set("display_type","5");
  if(focus)u.searchParams.set("focus",`${focus[0]},${focus[1]}`);
  const r=await fetch(u.toString(),{headers:{Accept:"application/json"}});
  if(!r.ok)throw Error("VIETMAP Autocomplete HTTP "+r.status);
  const j=await r.json();
  return Array.isArray(j)?j:(j.data||j.features||[]);
}
async function vietmapPlace(refid){
  if(!VIETMAP_API_KEY||!refid)return null;
  const u=new URL(VIETMAP_PLACE_URL);u.searchParams.set("apikey",VIETMAP_API_KEY);u.searchParams.set("refid",refid);
  const r=await fetch(u.toString(),{headers:{Accept:"application/json"}});
  if(!r.ok)throw Error("VIETMAP Place HTTP "+r.status);
  const j=await r.json();
  const obj=j?.data||j?.result||j;
  const lat=Number(obj?.lat ?? obj?.location?.lat), lng=Number(obj?.lng ?? obj?.location?.lng);
  const label=obj?.display||obj?.address||obj?.name||"";
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
  return {lat,lng,label};
}
function vietmapFocuses(text){
  const q=String(text||"").toLowerCase();
  const hanoi=q.includes("hà nội")||q.includes("ha noi")||q.includes("hanoi")||q.includes("hn");
  const thanhhoa=q.includes("thanh hóa")||q.includes("thanh hoa")||q.includes("hoằng")||q.includes("hoang hoa")||q.includes("sầm sơn")||q.includes("sam son")||q.includes("bỉm sơn")||q.includes("bim son");
  const arr=[];
  if(hanoi)arr.push([21.0285,105.8542]);
  if(thanhhoa)arr.push([19.8067,105.7852]);
  if(!arr.length){arr.push([19.8067,105.7852],[21.0285,105.8542]);}
  return arr;
}
function normalizeVietmapSuggestion(x){
  const label=x?.display||x?.address||[x?.name,x?.boundaries?.map?.(b=>b.name).filter(Boolean).join(",")].filter(Boolean).join(" ")||"";
  return {refid:x?.ref_id||x?.refId||x?.id||"",label,lat:Number(x?.lat),lng:Number(x?.lng),source:"vietmap"};
}
async function geocodeAddress(field,value){
  const text=String(value||"").trim(),box=$(field+"Suggestions");
  if(!box)return;
  if(text.length<2){box.innerHTML="";box.classList.remove("show");return;}
  box.innerHTML='<div class="geo-loading">🔎 Đang tìm địa chỉ VIETMAP…</div>';box.classList.add("show");
  const render=(items)=>{
    box.innerHTML=items.map((x,i)=>`<button type="button" class="geo-option" data-refid="${esc(x.refid||"")}" data-lat="${Number(x.lat)||0}" data-lng="${Number(x.lng)||0}" data-label="${esc(x.label||"")}"><b>${esc(x.label||"Địa chỉ phù hợp")}</b><small>📍 VIETMAP · Chọn địa chỉ này</small></button>`).join("")||'<div class="geo-loading">Không tìm thấy địa chỉ. Hãy nhập rõ hơn, ví dụ xã/phường + huyện/thành phố.</div>' ;
    box.querySelectorAll('.geo-option').forEach(btn=>btn.addEventListener('click',async()=>{
      const refid=btn.dataset.refid; let lat=Number(btn.dataset.lat)||null,lng=Number(btn.dataset.lng)||null,label=btn.dataset.label||"";
      try{if(refid){const d=await vietmapPlace(refid);if(d){lat=d.lat;lng=d.lng;label=d.label||label;}}}catch(e){console.warn("VIETMAP Place",e)}
      chooseGeo(field,lat||0,lng||0,label);
    }));
  };
  try{
    const local=[...new Set(trips.flatMap(t=>[t.pickup,t.dropoff]).map(x=>String(x||"").trim()).filter(Boolean))].filter(x=>x.toLowerCase().includes(text.toLowerCase())).slice(0,4).map(x=>({refid:"",lat:0,lng:0,label:x,source:"local"}));
    if(local.length){render(local);return;}
    const key="vm:"+text.toLowerCase();const cached=geoCache.get(key);
    if(cached&&Date.now()-cached.time<10*60*1000){render(cached.items);return;}
    let merged=[];const seen=new Set();
    for(const focus of vietmapFocuses(text)) {
      const arr=await vietmapAutocomplete(text,focus);
      for(const raw of arr.slice(0,10)){const x=normalizeVietmapSuggestion(raw);if(!x.label)continue;const k=x.refid||x.label.toLowerCase();if(seen.has(k))continue;seen.add(k);merged.push(x);}
    }
    merged=merged.slice(0,10);
    geoCache.set(key,{time:Date.now(),items:merged});
    render(merged);
  }catch(e){
    console.warn("VIETMAP geocode:",e);
    box.innerHTML=`<div class="geo-loading">⚠️ ${esc(e?.message||"Không tải được gợi ý VIETMAP.")}<br><small>Hãy cấu hình VIETMAP API Key rồi tải lại trang.</small></div>`;
  }
}


// V7.2.7 — Bản đồ chọn vị trí cho điểm đón/trả.
let bookingLocationMap=null,bookingLocationMarkers={pickup:null,dropoff:null},bookingLocationTarget="pickup";
function bookingMapValid(lat,lng){return Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lng))<=180;}
function bookingMapSetTarget(target){bookingLocationTarget=target==="dropoff"?"dropoff":"pickup";document.querySelectorAll(".booking-map-target").forEach(b=>b.classList.toggle("active",b.dataset.target===bookingLocationTarget));const t=$("bookingMapTargetText");if(t)t.textContent=bookingLocationTarget==="pickup"?"Đang chọn ĐIỂM ĐÓN":"Đang chọn ĐIỂM TRẢ";const q=$("bookingMapSearch"),input=$(bookingLocationTarget);if(q){q.placeholder=bookingLocationTarget==="pickup"?"Tìm điểm đón trên bản đồ…":"Tìm điểm trả trên bản đồ…";if(input&&input.value&&!q.value)q.value=input.value;}}
function bookingMapPut(type,lat,lng,label){if(!bookingLocationMap||!bookingMapValid(lat,lng)||!window.vietmapgl)return;const pos=[Number(lng),Number(lat)];if(!bookingLocationMarkers[type]){const el=document.createElement("div");el.className="booking-map-marker "+type;el.textContent=type==="pickup"?"🚐":"📍";bookingLocationMarkers[type]=new window.vietmapgl.Marker({element:el,anchor:"bottom"}).setLngLat(pos).addTo(bookingLocationMap);}else bookingLocationMarkers[type].setLngLat(pos);bookingLocationMarkers[type].setPopup(new window.vietmapgl.Popup({offset:18}).setHTML(`<b>${type==="pickup"?"📍 Điểm đón":"🏁 Điểm trả"}</b><br>${esc(label||"Vị trí đã chọn")}`));}
function bookingMapFocus(lat,lng,zoom=16){if(!bookingLocationMap||!bookingMapValid(lat,lng))return;try{bookingLocationMap.flyTo({center:[Number(lng),Number(lat)],zoom,duration:700,essential:true});}catch(e){}}
function bookingMapSelect(field,lat,lng,label){if((field==="pickup"||field==="dropoff")&&bookingMapValid(lat,lng)){bookingMapPut(field,lat,lng,label);bookingMapFocus(lat,lng,17);bookingMapSetTarget(field);}}
window.bookingMapSelect=bookingMapSelect;
function bookingMapClick(lng,lat){const type=bookingLocationTarget,input=$(type),la=$(type+"Lat"),lo=$(type+"Lng"),label=`Vị trí trên bản đồ (${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)})`;if(input)input.value=label;if(la)la.value=lat;if(lo)lo.value=lng;bookingMapPut(type,lat,lng,label);bookingMapFocus(lat,lng,17);const q=$("bookingMapSearch");if(q)q.value="";const st=$("bookingMapStatus");if(st)st.textContent=`✓ Đã chọn ${type==="pickup"?"điểm đón":"điểm trả"} trên bản đồ`;}
async function initBookingLocationMap(){const host=$("bookingLocationMap");if(!host)return;try{const vm=await loadVietMapGL();if(!vm)throw new Error("Không tải được VIETMAP GL JS.");if(bookingLocationMap)try{bookingLocationMap.remove()}catch(e){}bookingLocationMarkers={pickup:null,dropoff:null};bookingLocationMap=new vm.Map({container:host,style:`${VIETMAP_STYLE_URL}?apikey=${encodeURIComponent(VIETMAP_API_KEY)}`,center:[105.7852,19.8067],zoom:10.5,pitch:0,bearing:0,dragRotate:false,touchPitch:false,attributionControl:true});bookingLocationMap.addControl(new vm.NavigationControl({showCompass:false}),"top-right");bookingLocationMap.on("load",()=>{["pickup","dropoff"].forEach(type=>{const lat=$(type+"Lat")?.value,lng=$(type+"Lng")?.value;if(bookingMapValid(lat,lng))bookingMapPut(type,lat,lng,$(type)?.value||"");});const lat=$(bookingLocationTarget+"Lat")?.value,lng=$(bookingLocationTarget+"Lng")?.value;if(bookingMapValid(lat,lng))bookingMapFocus(lat,lng,16);});bookingLocationMap.on("click",e=>bookingMapClick(e.lngLat.lng,e.lngLat.lat));bookingLocationMap.on("error",e=>{console.warn("Booking map error",e?.error||e);const st=$("bookingMapStatus");if(st)st.textContent="⚠️ Không tải được lớp bản đồ. Kiểm tra VIETMAP API Key / tên miền Netlify.";});bookingMapSetTarget(bookingLocationTarget);}catch(e){console.warn("Booking location map:",e);const st=$("bookingMapStatus");if(st)st.innerHTML=`⚠️ ${esc(e?.message||"Không tải được bản đồ.")}<br><small>Kiểm tra VIETMAP API Key và tên miền Netlify.</small>`;}}
async function bookingMapSearchNow(){const q=String($("bookingMapSearch")?.value||"").trim(),box=$("bookingMapSearchSuggestions");if(!box||q.length<2)return;box.innerHTML='<div class="geo-loading">🔎 Đang tìm địa điểm VIETMAP…</div>';box.classList.add("show");try{let merged=[],seen=new Set();for(const focus of vietmapFocuses(q)){const arr=await vietmapAutocomplete(q,focus);for(const raw of arr||[]){const x=normalizeVietmapSuggestion(raw);if(!x.label)continue;let lat=x.lat,lng=x.lng;if(x.refid&&!bookingMapValid(lat,lng)){try{const d=await vietmapPlace(x.refid);if(d){lat=d.lat;lng=d.lng;x.label=d.label||x.label;}}catch(e){}}if(!bookingMapValid(lat,lng))continue;const k=(x.refid||x.label).toLowerCase();if(seen.has(k))continue;seen.add(k);merged.push({...x,lat,lng});}}box.innerHTML=merged.slice(0,8).map(x=>`<button type="button" class="geo-option booking-map-option"><b>${esc(x.label)}</b><small>📍 VIETMAP · Chọn ${bookingLocationTarget==="pickup"?"điểm đón":"điểm trả"}</small></button>`).join("")||'<div class="geo-loading">Không tìm thấy địa điểm. Hãy nhập rõ hơn.</div>';[...box.querySelectorAll(".booking-map-option")].forEach((btn,i)=>btn.addEventListener("click",()=>{const x=merged[i];chooseGeo(bookingLocationTarget,x.lat,x.lng,x.label);box.innerHTML="";box.classList.remove("show");}));}catch(e){box.innerHTML=`<div class="geo-loading">⚠️ ${esc(e?.message||"Không tìm được địa điểm.")}</div>`;}}
function bookingMapUseCurrent(){if(!navigator.geolocation)return alert("Thiết bị không hỗ trợ GPS.");const btn=$("bookingMapGpsBtn");if(btn)btn.disabled=true;navigator.geolocation.getCurrentPosition(pos=>{bookingMapClick(pos.coords.longitude,pos.coords.latitude);if(btn)btn.disabled=false;},err=>{if(btn)btn.disabled=false;alert("Không lấy được vị trí hiện tại: "+(err?.message||"hãy cấp quyền vị trí."));},{enableHighAccuracy:true,timeout:10000,maximumAge:30000});}

function addressOptions(){const values=[...new Set(trips.flatMap(t=>[t.pickup,t.dropoff]).map(x=>String(x||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi"));return values.map(x=>`<option value="${esc(x)}"></option>`).join("");}
function normalizeBookingPhoneInput(el){
  if(!el)return;
  const raw=String(el.value||"").trim();
  let digits=raw.replace(/\D/g,"");
  // Chuẩn hóa +84/84 về số nội địa trước khi giới hạn 10 chữ số.
  if((raw.startsWith("+84")||digits.startsWith("84"))&&digits.length===11)digits="0"+digits.slice(2);
  el.value=digits.slice(0,10);
}


const FIXED_TRIP_DEFAULTS=[
  {id:"03",time:"03:00",name:"Chuyến 03h00",pickup:"Thanh Hóa",dropoff:"Hà Nội"},
  {id:"08",time:"08:00",name:"Chuyến 08h00",pickup:"Hà Nội",dropoff:"Thanh Hóa"}
];
let dashboardFilterDriver="";
let dashboardFilterTrip="";
let dashboardFilterDate="";
let dashboardStatusFilter="all";
let dashboardSearchApplied=false;
let dashboardSelectedIds=new Set();
let dispatcherCustomerSortMode="pickup";
let fixedTripTemplates=JSON.parse(localStorage.getItem("trungchuyen_fixed_trip_templates")||"null");
if(!Array.isArray(fixedTripTemplates)||!fixedTripTemplates.length){fixedTripTemplates=FIXED_TRIP_DEFAULTS.map(x=>({...x}));localStorage.setItem("trungchuyen_fixed_trip_templates",JSON.stringify(fixedTripTemplates));}


function startDashboardRealtimeClock(){
  if(dashboardClockTimer)clearInterval(dashboardClockTimer);
  dashboardClockTimer=setInterval(()=>{
    if(!document.getElementById("dashboardList"))return;
    if(me?.role==="dispatcher"){
      // Điều hành: chỉ cập nhật các con số mặc định, tuyệt đối không tự bung danh sách khách.
      if(document.querySelector(".dispatcher-dashboard")) renderDispatcherResults(false);
      if(document.getElementById("dashboardDate")?.value===todayISO()) updatePlanBookingAvailability();
      return;
    }
    // Lái xe: cập nhật bảng công việc theo giờ Việt Nam mà không cần F5.
    renderDashboardGroup(trips);
  },15000);
}

function dashboard(){
  // Điều hành: mặc định CHỈ hiện tổng số khách trong ngày hiện tại,
  // không tự bung danh sách chuyến/khách dù chuyến đã qua, đang tới hay tương lai.
  // Chỉ khi điều hành chọn tài xế, chuyến, ngày hoặc bấm một nhóm trạng thái
  // thì danh sách khách mới được mở.
  if(me.role==="dispatcher") return dispatcherDashboard();

  // Tài xế mặc định xem hôm nay nhưng có thể chọn ngày trước/sau để tra lịch công việc.
  const today=todayISO();
  if(!driverWorkDate)driverWorkDate=today;
  const selectedDate=driverWorkDate;
  const dateTrips=trips.filter(t=>t.trip_date===selectedDate && t.driver_id===me.id);
  const totalPax=dateTrips.reduce((sum,t)=>sum+(+t.passenger_count||0),0);
  const pendingPax=dateTrips.filter(t=>["wait","assigned","received","arrived"].includes(String(t.status||""))).reduce((sum,t)=>sum+(+t.passenger_count||0),0);
  const tripCount=new Set(dateTrips.map(t=>`${t.trip_plan_key||""}|${String(t.pickup_time||"").slice(0,5)}`)).size;
  const isToday=selectedDate===today;
  $("content").innerHTML=`
    <div class="card daily-board-head driver-daily-head">
      <div class="driver-summary-row">
        <div class="driver-work-date-controls"><input id="driverWorkDateInput" type="date" value="${esc(selectedDate)}" onchange="driverWorkDateChange(this.value)" aria-label="Tìm kiếm ngày"></div>
        <div class="driver-kpi-row"><div><b>${tripCount}</b><small>Tổng chuyến</small></div><div><b>${totalPax}</b><small>Tổng khách</small></div><div><b>${pendingPax}</b><small>Khách chưa đón</small></div></div>
        <button type="button" class="btn primary driver-add-customer" onclick="addTrip()">＋ Thêm khách</button>
      </div>
    </div>
    <div id="dashboardList" class="daily-trip-board"></div>`;
  renderDashboardGroup(dateTrips);
  startDashboardRealtimeClock();
}

function dispatcherDashboard(){
  const filterDate=dashboardFilterDate||"";
  const tripOptions=dispatcherTripOptions("",filterDate);
  const hasSearch=dashboardSearchApplied || dashboardFilterDriver || dashboardFilterTrip || dashboardFilterDate || dashboardStatusFilter!=="all" || dashboardSearch.trim();
  const baseRows=getDispatcherFilteredRows(false);
  const stats=dashboardStats(baseRows);
  const dateOptions=[...new Set(trips.map(t=>t.trip_date).filter(Boolean))].sort().reverse();

  $("content").innerHTML=`
    <div class="card dispatcher-dashboard">
      <div class="waiting-list-head">
        <div>
          <h3>📊 Tổng quan điều hành</h3>
          <span class="muted">Mặc định chỉ hiển thị số liệu tổng hợp. Danh sách khách chỉ mở khi bạn tìm kiếm hoặc chọn nhóm trạng thái.</span>
        </div>
        <div class="daily-date">📅 <b>Không mặc định theo ngày</b></div>
      </div>

      <div class="dispatcher-search-panel">
        <div class="dispatcher-search-head">
          <div class="dispatcher-search-title">🔎 Tra cứu khách hàng</div>
          <div class="dispatcher-stat-inline">
            ${dispatcherStatCard("all","👥","Tổng",stats.total,"stat-all")}
            ${dispatcherStatCard("pending","🟡","Chưa đón",stats.pending,"stat-pending")}
            ${dispatcherStatCard("picked","🟢","Đã đón",stats.picked,"stat-picked")}
            ${dispatcherStatCard("done","🏁","Đã trả",stats.done,"stat-done")}
            ${dispatcherStatCard("failed_pickup","❌","Không đón",stats.failed,"stat-failed")}
          </div>
        </div>
        <div class="dispatcher-search-grid">
          <div class="field"><label>🚐 Theo tài xế</label><select id="dashboardDriverFilter" class="driver-select"><option value="">Tất cả tài xế</option>${(drivers||[]).filter(d=>d.active!==false).sort((a,b)=>driverDisplayName(a).localeCompare(driverDisplayName(b),"vi")).map(d=>`<option value="${esc(d.id)}" ${String(d.id)===String(dashboardFilterDriver)?"selected":""}>${esc(driverDisplayName(d))}${d.phone?" · "+esc(d.phone):""}</option>`).join("")}</select></div>
          <div class="field"><label>🚌 Theo chuyến</label><select id="dashboardTripFilter" class="driver-select"><option value="">Tất cả chuyến</option>${tripOptions.map(x=>`<option value="${esc(x)}" ${String(x)===String(dashboardFilterTrip)?"selected":""}>🕐 ${esc(x)} · ${esc(dispatcherTripName(x,filterDate))}</option>`).join("")}</select></div>
          <div class="field"><label>📅 Theo ngày</label><select id="dashboardDateFilter" class="driver-select"><option value="">Tất cả ngày</option>${dateOptions.map(d=>`<option value="${esc(d)}" ${d===filterDate?"selected":""}>${esc(formatDateVN(d))}</option>`).join("")}</select></div>
          <div class="field"><label>🔤 Từ khóa</label><input id="dashboardKeyword" value="${esc(dashboardSearch)}" placeholder="Tên, số điện thoại, điểm đón, điểm trả..."></div>
        </div>
        <div class="actions dispatcher-search-actions">
          <button class="btn primary" type="button" onclick="applyDispatcherSearch()">🔎 Tìm kiếm</button>
          <button class="btn ghost" type="button" onclick="clearDispatcherSearch()">↺ Xóa lọc</button>
        </div>
      </div>

      <div id="dashboardList" class="daily-trip-board"></div>
    </div>`;

  const ds=$("dashboardDriverFilter"),ts=$("dashboardTripFilter"),dt=$("dashboardDateFilter");
  ds?.addEventListener("change",()=>{
    dashboardFilterDriver=ds.value;
    // Keep the selected trip and date while changing the driver.
    dashboardSearchApplied=true;
    dispatcherDashboard();
  });
  ts?.addEventListener("change",()=>{dashboardFilterTrip=ts.value;dashboardSearchApplied=true;renderDispatcherResults(true)});
  dt?.addEventListener("change",()=>{dashboardFilterDate=dt.value||"";dashboardFilterTrip="";dashboardSearchApplied=true;dispatcherDashboard()});
  $("dashboardKeyword")?.addEventListener("keydown",e=>{if(e.key==="Enter")applyDispatcherSearch()});

  renderDispatcherResults(hasSearch);
  startDashboardRealtimeClock();
}

function getDispatcherFilteredRows(includeStatus=true){
  let rows=[...trips];
  if(dashboardFilterDriver)rows=rows.filter(t=>String(t.driver_id)===String(dashboardFilterDriver));
  if(dashboardFilterTrip)rows=rows.filter(t=>formatTime(t.pickup_time)===String(dashboardFilterTrip));
  if(dashboardFilterDate)rows=rows.filter(t=>t.trip_date===dashboardFilterDate);
  const q=dashboardSearch.trim().toLowerCase();
  if(q)rows=rows.filter(t=>[t.name,t.phone,t.pickup,t.dropoff,t.note,t.driver?.name,t.driver?.phone,statusNames[t.status]||"",formatTime(t.pickup_time),t.trip_date].join(" ").toLowerCase().includes(q));
  if(includeStatus&&dashboardStatusFilter!=="all"){
    const statuses=dashboardStatusFilter==="pending"?["wait","assigned","received","arrived"]:[dashboardStatusFilter];
    rows=rows.filter(t=>statuses.includes(t.status));
  }
  return rows;
}

function dispatcherStatCard(filter,icon,label,value,cls){
  return `<button type="button" class="dispatcher-stat-card ${cls} ${dashboardStatusFilter===filter?"selected":""}" onclick="selectDispatcherStatus('${filter}')"><span class="dispatcher-stat-icon">${icon}</span><span class="dispatcher-stat-label">${label}</span><strong>${value}</strong></button>`;
}

function dashboardStats(rows){
  const pax=(arr)=>arr.reduce((n,t)=>n+(+t.passenger_count||0),0);
  return {
    total:pax(rows),
    pending:pax(rows.filter(t=>["wait","assigned","received","arrived"].includes(t.status))),
    picked:pax(rows.filter(t=>t.status==="picked")),
    done:pax(rows.filter(t=>t.status==="done")),
    failed:pax(rows.filter(t=>t.status==="failed_pickup"))
  };
}

function dispatcherTripOptions(driverId,date){
  let rows=trips;
  if(driverId)rows=rows.filter(t=>String(t.driver_id)===String(driverId));
  if(date)rows=rows.filter(t=>t.trip_date===date);
  return [...new Set(rows.map(t=>formatTime(t.pickup_time)).filter(Boolean))].sort();
}

function dispatcherTripName(time,date){
  const t=trips.find(x=>(!date||x.trip_date===date)&&formatTime(x.pickup_time)===String(time));
  const plan=t?getTripPlanForCustomer(t):null;
  return plan?.name||`Chuyến ${time}`;
}

function selectDispatcherStatus(filter){
  dashboardStatusFilter=filter;
  dashboardSearchApplied=true;
  renderDispatcherResults(true);
  document.querySelectorAll(".dispatcher-stat-card").forEach(x=>x.classList.remove("selected"));
  const cards=document.querySelectorAll(".dispatcher-stat-card");
  const map={all:0,pending:1,picked:2,done:3,failed_pickup:4};
  if(cards[map[filter]])cards[map[filter]].classList.add("selected");
}

function applyDispatcherSearch(){
  dashboardFilterDriver=$("dashboardDriverFilter")?.value||"";
  dashboardFilterTrip=$("dashboardTripFilter")?.value||"";
  dashboardFilterDate=$("dashboardDateFilter")?.value||"";
  dashboardSearch=$("dashboardKeyword")?.value.trim()||"";
  dashboardSearchApplied=true;
  renderDispatcherResults(true);
}

function clearDispatcherSearch(){
  dashboardFilterDriver="";
  dashboardFilterTrip="";
  dashboardFilterDate="";
  dashboardStatusFilter="all";
  dashboardSearch="";
  dashboardSearchApplied=false;
  dispatcherDashboard();
}

function dispatcherCustomerOrderKey(){return `dispatcher-customer-order:${dashboardFilterDate||"all-date"}:${dashboardFilterTrip||"all-trip"}:${dashboardFilterDriver||"all-driver"}`;}
function readDispatcherCustomerOrder(){try{const x=JSON.parse(localStorage.getItem(dispatcherCustomerOrderKey())||"[]");return Array.isArray(x)?x.map(String):[];}catch(e){return [];}}
function saveDispatcherCustomerOrder(ids){try{localStorage.setItem(dispatcherCustomerOrderKey(),JSON.stringify(ids.map(String)));}catch(e){}}
function toggleDispatcherCustomerSort(){dispatcherCustomerSortMode=dispatcherCustomerSortMode==="pickup"?"manual":"pickup";renderDispatcherResults(true);}
function moveDispatcherCustomer(id,direction){
  let rows=getDispatcherFilteredRows(true);
  const saved=readDispatcherCustomerOrder(),pos=new Map(saved.map((x,i)=>[x,i]));
  if(dispatcherCustomerSortMode==="pickup")rows.sort((a,b)=>String(a.trip_date||"").localeCompare(String(b.trip_date||""))||String(a.pickup_time||"").localeCompare(String(b.pickup_time||""))||String(a.pickup||"").localeCompare(String(b.pickup||""),"vi")||String(a.name||"").localeCompare(String(b.name||""),"vi"));
  else rows.sort((a,b)=>(pos.get(String(a.id))??1e9)-(pos.get(String(b.id))??1e9)||String(a.trip_date||"").localeCompare(String(b.trip_date||""))||String(a.pickup_time||"").localeCompare(String(b.pickup_time||"")));
  const i=rows.findIndex(x=>String(x.id)===String(id)),j=i+(direction==="up"?-1:1);if(i<0||j<0||j>=rows.length)return;
  [rows[i],rows[j]]=[rows[j],rows[i]];dispatcherCustomerSortMode="manual";
  const merged=[...new Set([...rows.map(x=>String(x.id)),...saved])];saveDispatcherCustomerOrder(merged);renderDispatcherResults(true);
}

function renderDispatcherResults(forceShow=false){
  const box=$("dashboardList");if(!box)return;
  const hasSearch=forceShow||dashboardSearchApplied||dashboardFilterDriver||dashboardFilterTrip||dashboardFilterDate||dashboardStatusFilter!=="all"||dashboardSearch.trim();
  if(!hasSearch){
    dashboardSelectedIds.clear();
    box.innerHTML=`<div class="dispatcher-default-empty"><div class="dispatcher-default-number">👥 ${dashboardStats(getDispatcherFilteredRows(false)).total}</div><b>tổng số khách</b><span>Chưa hiển thị chi tiết chuyến và khách.</span><small>Chọn tài xế, chuyến, ngày, từ khóa hoặc bấm một nhóm trạng thái để xem.</small></div>`;
    return;
  }

  let rows=getDispatcherFilteredRows(true);
  const savedOrder=readDispatcherCustomerOrder();
  const savedPosition=new Map(savedOrder.map((id,i)=>[String(id),i]));
  if(dispatcherCustomerSortMode==="pickup"){
    rows.sort((a,b)=>{
      const aBoarded=["picked","done"].includes(String(a.status||""))?1:0;
      const bBoarded=["picked","done"].includes(String(b.status||""))?1:0;
      if(aBoarded!==bBoarded)return aBoarded-bBoarded;
      return String(a.trip_date||"").localeCompare(String(b.trip_date||""))||String(a.pickup_time||"").localeCompare(String(b.pickup_time||""))||String(a.pickup||"").localeCompare(String(b.pickup||""),"vi")||String(a.name||"").localeCompare(String(b.name||""),"vi");
    });
  }else{
    rows.sort((a,b)=>(savedPosition.get(String(a.id))??1e9)-(savedPosition.get(String(b.id))??1e9)||String(a.trip_date||"").localeCompare(String(b.trip_date||""))||String(a.pickup_time||"").localeCompare(String(b.pickup_time||"")));
  }
  const rowIds=new Set(rows.map(t=>String(t.id)));
  dashboardSelectedIds=new Set([...dashboardSelectedIds].filter(id=>rowIds.has(String(id))));

  const title=dashboardStatusFilter==="all"?"Danh sách khách":({pending:"Khách chưa đón",picked:"Khách đã đón",done:"Khách đã trả",failed_pickup:"Khách không đón được"}[dashboardStatusFilter]||"Danh sách khách");
  const selectedDriver=drivers.find(d=>String(d.id)===String(dashboardFilterDriver));
  const scopeParts=[];
  if(dashboardFilterDate)scopeParts.push(formatDateVN(dashboardFilterDate)); else scopeParts.push("Tất cả ngày");
  if(selectedDriver)scopeParts.push("🚐 "+driverDisplayName(selectedDriver));
  if(dashboardFilterTrip)scopeParts.push("🕐 "+dashboardFilterTrip);
  if(dashboardSearch.trim())scopeParts.push("🔤 "+dashboardSearch.trim());

  const pax=rows.reduce((n,t)=>n+(+t.passenger_count||0),0);
  const selectedCount=dashboardSelectedIds.size;
  const allSelected=rows.length>0 && rows.every(t=>dashboardSelectedIds.has(String(t.id)));
  const bulkToolbar=`<div class="dispatcher-bulk-toolbar">
    <label class="bulk-select-all"><input type="checkbox" ${allSelected?"checked":""} onchange="toggleSelectAllDashboard(this.checked)"> <b>Chọn tất cả</b></label>
    <span id="dashboardSelectedCount" class="bulk-selected-count">Đã chọn <b>${selectedCount}</b> khách</span>
    <button type="button" class="btn primary bulk-assign-btn" ${selectedCount?"":"disabled"} onclick="bulkAssignSelected()">🚐 Phân công khách đã chọn</button>
    <button type="button" class="btn danger bulk-delete-btn" ${selectedCount?"":"disabled"} onclick="deleteSelectedDashboardTrips()">🗑️ Xóa khách đã chọn</button>
  </div>`;

  box.innerHTML=`<div class="dispatcher-result-head"><div><h3>${title}</h3><span class="muted">${esc(scopeParts.join(" · "))}</span></div><div class="dispatcher-order-tools"><button type="button" class="btn ghost compact-btn" onclick="toggleDispatcherCustomerSort()">${dispatcherCustomerSortMode==="pickup"?"🔤 Đang xếp theo điểm đón":"↕ Đang xếp thủ công"}</button><b>${pax} khách</b></div></div>${bulkToolbar}${rows.map((t,i)=>card(t,{dispatcherIndex:i,dispatcherLength:rows.length})).join("")||'<div class="dispatcher-default-empty"><b>Không có khách phù hợp.</b><span>Hãy đổi tài xế, chuyến, ngày, từ khóa hoặc trạng thái.</span></div>'}`;
}

function updateDashboardBulkToolbar(){
  const count=document.getElementById("dashboardSelectedCount");
  const btn=document.querySelector(".bulk-delete-btn");
  const assignBtn=document.querySelector(".bulk-assign-btn");
  const label=document.querySelector(".bulk-select-all input");
  if(count)count.innerHTML=`Đã chọn <b>${dashboardSelectedIds.size}</b> khách`;
  if(btn)btn.disabled=dashboardSelectedIds.size===0;
  if(assignBtn)assignBtn.disabled=dashboardSelectedIds.size===0;
  if(label){
    const rows=getDispatcherFilteredRows(true);
    label.checked=rows.length>0&&rows.every(t=>dashboardSelectedIds.has(String(t.id)));
    label.indeterminate=rows.some(t=>dashboardSelectedIds.has(String(t.id)))&&!label.checked;
  }
}

function toggleDashboardSelection(id,checked){
  const key=String(id);
  if(checked)dashboardSelectedIds.add(key);else dashboardSelectedIds.delete(key);
  updateDashboardBulkToolbar();
}

function toggleSelectAllDashboard(checked){
  const rows=getDispatcherFilteredRows(true);
  rows.forEach(t=>{const id=String(t.id);if(checked)dashboardSelectedIds.add(id);else dashboardSelectedIds.delete(id);});
  updateDashboardBulkToolbar();
}

async function deleteSelectedDashboardTrips(){
  const ids=[...dashboardSelectedIds].map(x=>String(x)).filter(Boolean);
  if(!ids.length)return;
  const rows=trips.filter(t=>ids.includes(String(t.id)));
  const pax=rows.reduce((n,t)=>n+(+t.passenger_count||0),0);
  if(!confirm(`Xóa ${ids.length} khách (${pax} chỗ khách)?\n\nHành động này sẽ xóa các đặt vé đã chọn khỏi hệ thống và không thể hoàn tác.`))return;
  const {error}=await sb.from("trips").delete().in("id",ids);
  if(error){alert(error.message);return;}
  dashboardSelectedIds.clear();
  await refresh();
  renderDispatcherResults(true);
}

function bulkAssignSelected(){
  if(me?.role!=="dispatcher")return;
  const ids=[...dashboardSelectedIds].map(String).filter(Boolean);
  const rows=trips.filter(t=>ids.includes(String(t.id)));
  if(!rows.length)return alert("Chưa chọn khách.");
  const opts=(drivers||[]).filter(d=>d.active!==false).sort((a,b)=>driverDisplayName(a).localeCompare(driverDisplayName(b),"vi")).map(d=>`<option value="${esc(d.id)}">${esc(driverDisplayName(d))}${d.phone?" · "+esc(d.phone):""}</option>`).join("");
  $("content").insertAdjacentHTML("beforeend",`<div class="assign-overlay" id="bulkAssignOverlay"><div class="assign-modal bulk-assign-modal">
    <div class="assign-head"><div><h3>🚐 Phân công nhiều khách</h3><div class="muted">Đã chọn ${rows.length} khách. Gán từng khách cho từng tài xế.</div></div><button class="modal-close" onclick="closeBulkAssign()">×</button></div>
    <div class="bulk-assign-quick"><label>Gán nhanh tất cả cho</label><select id="bulkAssignAllDriver" class="driver-select"><option value="">-- Không áp dụng --</option>${opts}</select><button type="button" class="btn ghost" onclick="applyBulkAssignAll()">Áp dụng</button></div>
    <div class="bulk-assign-list">${rows.map(t=>`<div class="bulk-assign-row"><div class="bulk-assign-customer"><b>${esc(t.name||"Khách")}</b><span>📍 ${esc(t.pickup||"")} · 🕐 ${esc(formatTime(t.pickup_time))} · 👥 ${+t.passenger_count||0}</span></div><select class="driver-select bulk-driver-choice" data-bulk-trip="${esc(t.id)}"><option value="">-- Chờ phân công --</option>${opts}</select></div>`).join("")}</div>
    <div class="actions assign-actions"><button class="btn ghost" onclick="closeBulkAssign()">Hủy</button><button class="btn primary" onclick="saveBulkAssign()">✓ Lưu phân công</button></div>
  </div></div>`);
}
function applyBulkAssignAll(){const id=$("bulkAssignAllDriver")?.value||"";if(id)document.querySelectorAll(".bulk-driver-choice").forEach(s=>s.value=id);}
function closeBulkAssign(){document.getElementById("bulkAssignOverlay")?.remove();}
async function saveBulkAssign(){
  if(me?.role!=="dispatcher"||window._tcBulkAssignSaving)return;
  const choices=[...document.querySelectorAll(".bulk-driver-choice")];
  if(!choices.length)return;
  window._tcBulkAssignSaving=true;
  const saveBtn=document.querySelector("#bulkAssignOverlay .assign-actions .btn.primary");
  if(saveBtn){saveBtn.disabled=true;saveBtn.textContent="Đang lưu phân công…";}
  try{
    const groups=new Map();
    choices.forEach(s=>{const id=String(s.dataset.bulkTrip||"");const driverId=s.value||null;if(!groups.has(driverId))groups.set(driverId,[]);groups.get(driverId).push(id);});
    // Cập nhật các nhóm tài xế đồng thời, thay vì chờ từng nhóm lần lượt.
    const updates=await Promise.all([...groups].map(async([driverId,ids])=>{
      const nextStatus=driverId?"assigned":"wait";
      const result=await sb.from("trips").update({driver_id:driverId,status:nextStatus}).in("id",ids);
      return {driverId,ids,nextStatus,error:result.error};
    }));
    const failed=updates.find(x=>x.error);
    if(failed){alert(failed.error.message||"Không lưu được phân công.");return;}

    // Ghi lịch sử trong một lần insert cho toàn bộ khách được phân công.
    const history=updates.filter(x=>x.nextStatus==="assigned").flatMap(x=>x.ids.map(id=>({trip_id:id,status:"assigned",user_id:me.id})));
    if(history.length){
      const h=await sb.from("status_history").insert(history);
      if(h.error)console.warn("Không ghi được lịch sử phân công:",h.error);
    }

    // Gửi thông báo song song với giới hạn đồng thời để tránh làm chậm giao diện
    // hoặc tạo quá nhiều request push cùng lúc.
    const notifications=updates.filter(x=>x.nextStatus==="assigned"&&x.driverId).flatMap(x=>x.ids.map(id=>{
      const t=trips.find(row=>String(row.id)===String(id));
      return t?{driverId:x.driverId,id,body:`Điều hành vừa phân công khách ${t.name||"Khách"} · ${formatTime(t.pickup_time)}.`}:null;
    })).filter(Boolean);
    if(notifications.length){
      const pushWorker=async()=>{while(notifications.length){const n=notifications.shift();await sendPushToDriver(n.driverId,n.body,n.id);}};
      void Promise.all(Array.from({length:Math.min(5,notifications.length)},()=>pushWorker()));
    }

    dashboardSelectedIds.clear();closeBulkAssign();await refresh();dashboard();
  }catch(err){
    console.error("Bulk assign failed:",err);
    alert(err?.message||"Có lỗi khi lưu phân công.");
  }finally{
    window._tcBulkAssignSaving=false;
    if(saveBtn&&saveBtn.isConnected){saveBtn.disabled=false;saveBtn.textContent="✓ Lưu phân công";}
  }
}

function changeDashboardDate(value){
  if(me.role!=="dispatcher") return;
  dashboardDate=value||todayISO();
  dashboardSearch="";
  dashboard();
}

function driverDisplayName(d){return String(d?.name||d?.phone||d?.email||d?.id||"Tài xế");}

function driverPickupTripOptions(){
  const base=driverPickupDriverFilter?driverPickupDateTrips.filter(t=>String(t.driver_id)===String(driverPickupDriverFilter)):driverPickupDateTrips;
  return [...new Set(base.map(t=>String(t.pickup_time||"").slice(0,5)).filter(Boolean))].sort();
}

function renderDriverPickupDetails(){
  const host=document.getElementById("driverPickupDetails");
  if(!host)return;
  const q=driverPickupSearch.trim().toLowerCase();
  const filtered=driverPickupDateTrips.filter(t=>{
    if(driverPickupDriverFilter&&String(t.driver_id)!==String(driverPickupDriverFilter))return false;
    if(driverPickupTripFilter&&String(t.pickup_time||"").slice(0,5)!==String(driverPickupTripFilter))return false;
    if(q&&!([t.name,t.phone,t.pickup,t.dropoff,t.note,t.driver?.name,t.driver?.phone,formatTime(t.pickup_time)].join(" ").toLowerCase().includes(q)))return false;
    return true;
  });
  const by={};
  filtered.forEach(t=>{
    const d=t.driver||drivers.find(x=>String(x.id)===String(t.driver_id));
    const k=String(t.driver_id)+"¦"+formatTime(t.pickup_time);
    if(!by[k])by[k]={driver:d,driver_id:t.driver_id,time:formatTime(t.pickup_time),trips:[]};
    by[k].trips.push(t);
  });
  const rows=Object.values(by).sort((a,b)=>String(a.time).localeCompare(String(b.time))||driverDisplayName(a.driver).localeCompare(driverDisplayName(b.driver),"vi"));
  if(!driverPickupDriverFilter||!driverPickupTripFilter){host.innerHTML='<div class="driver-pickup-empty-select">👆 Chọn <b>tài xế/xe</b> và <b>chuyến</b> để xem chi tiết.</div>';return;}
  host.innerHTML=rows.map(g=>{
    const picked=g.trips.filter(t=>["picked","done"].includes(t.status)).reduce((n,t)=>n+(+t.passenger_count||0),0);
    const returned=g.trips.filter(t=>t.status==="done").reduce((n,t)=>n+(+t.passenger_count||0),0);
    const failed=g.trips.filter(t=>t.status==="failed_pickup").reduce((n,t)=>n+(+t.passenger_count||0),0);
    const pending=g.trips.filter(t=>["assigned","received","arrived"].includes(t.status)).reduce((n,t)=>n+(+t.passenger_count||0),0);
    const total=g.trips.reduce((n,t)=>n+(+t.passenger_count||0),0);
    const active=g.trips.filter(t=>["assigned","received","arrived"].includes(t.status));
    const names=active.map(t=>`<div class="driver-pickup-customer"><b>📍 ${esc(t.pickup||"Chưa có điểm đón")}</b><span>🏁 ${esc(t.dropoff||"")}</span><strong>👥 ${+t.passenger_count||0}</strong><small>${statusNames[t.status]||t.status}</small></div>`).join("");
    return `<div class="driver-pickup-card"><div class="driver-pickup-head"><b>🚐 ${esc(driverDisplayName(g.driver))}</b><span>🕐 ${esc(g.time)}</span></div><div class="driver-pickup-stats"><span>👥 Tổng <b>${total}</b></span><span>🟡 Chưa đón <b>${pending}</b></span><span>🟢 Đã đón <b>${picked}</b></span><span>🏁 Đã trả <b>${returned}</b></span><span>❌ Không đón <b>${failed}</b></span></div><div class="driver-pickup-customers">${names||'<span class="muted">Không còn khách đang chờ đón.</span>'}</div></div>`;
  }).join("")||'<div class="driver-pickup-empty-select">Không có dữ liệu phù hợp.</div>';
}

function updateDriverPickupSelectors(){
  const ds=$("driverPickupDriverFilter"),ts=$("driverPickupTripFilter");
  if(ds){
    const current=driverPickupDriverFilter;
    ds.innerHTML='<option value="">🚐 Chọn tài xế / xe</option>'+(drivers||[]).filter(d=>d.active!==false).sort((a,b)=>driverDisplayName(a).localeCompare(driverDisplayName(b),"vi")).map(d=>`<option value="${esc(d.id)}">${esc(driverDisplayName(d))}${d.phone?" · "+esc(d.phone):""}</option>`).join("");
    ds.value=current;
  }
  if(ts){
    const current=driverPickupTripFilter,opts=driverPickupTripOptions();
    ts.innerHTML='<option value="">🚌 Chọn chuyến</option>'+opts.map(t=>`<option value="${esc(t)}">🕐 ${esc(t)}</option>`).join("");
    ts.value=opts.includes(current)?current:"";
    driverPickupTripFilter=ts.value;
  }
}

function renderDriverPickupOverview(dateTrips=driverPickupDateTrips){
  driverPickupDateTrips=Array.isArray(dateTrips)?dateTrips:[];
  const existing=document.getElementById("driverPickupOverview"); if(existing)existing.remove();
  const host=document.createElement("div");host.id="driverPickupOverview";host.className="card driver-pickup-overview";
  host.innerHTML=`<div class="waiting-list-head"><div><h3>🚐 Tài xế đang đón khách</h3><span class="muted">Chọn tài xế/xe và chuyến để mở chi tiết.</span></div></div><div class="driver-pickup-toolbar"><input id="driverPickupSearchInput" class="driver-pickup-search" value="${esc(driverPickupSearch)}" placeholder="🔎 Tìm khách, điểm đón, điểm trả..."><select id="driverPickupDriverFilter" class="driver-select"><option value="">🚐 Chọn tài xế / xe</option></select><select id="driverPickupTripFilter" class="driver-select"><option value="">🚌 Chọn chuyến</option></select><button id="driverPickupClear" class="btn ghost" type="button">Xóa lọc</button></div><div id="driverPickupDetails"></div>`;
  const board=document.getElementById("dashboardList");if(board?.parentElement)board.parentElement.insertBefore(host,board);
  updateDriverPickupSelectors();renderDriverPickupDetails();
  $("driverPickupSearchInput")?.addEventListener("input",e=>{driverPickupSearch=e.target.value;renderDriverPickupDetails()});
  $("driverPickupDriverFilter")?.addEventListener("change",e=>{driverPickupDriverFilter=e.target.value;driverPickupTripFilter="";updateDriverPickupSelectors();renderDriverPickupDetails()});
  $("driverPickupTripFilter")?.addEventListener("change",e=>{driverPickupTripFilter=e.target.value;renderDriverPickupDetails()});
  $("driverPickupClear")?.addEventListener("click",()=>{driverPickupSearch="";driverPickupDriverFilter="";driverPickupTripFilter="";renderDriverPickupOverview()});
}

function dashboardGroupTitle(){
  if(me?.role==="driver" && dashboardGroup==="wait")return "Việc đang thực hiện";
  return ({all:"Tất cả khách",wait:"Chờ phân công",picked:"Đã đón",done:"Đã trả"}[dashboardGroup]||"Chờ phân công");
}

function driverWorkDateChange(value){if(me?.role!=="driver")return;driverWorkDate=value||todayISO();dashboard();}
function shiftDriverWorkDate(days){if(me?.role!=="driver")return;const base=driverWorkDate||todayISO();const d=new Date(`${base}T12:00:00`);d.setDate(d.getDate()+Number(days||0));driverWorkDate=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;dashboard();}
function selectDashboardGroup(group){dashboardGroup=group;dashboardSearch="";dashboard();}

function filterDashboardList(value){dashboardSearch=String(value||"");let all=trips;if(me.role==="driver")all=trips.filter(t=>t.driver_id===me.id);renderDashboardGroup(all);}

function clearDashboardSearch(){dashboardSearch="";let el=$("dashboardSearch");if(el)el.value="";let all=trips;if(me.role==="driver")all=trips.filter(t=>t.driver_id===me.id);renderDashboardGroup(all);if(el)el.focus();}

function renderDashboardGroup(all){
  ensureFixedTripPlans();
  const today=todayISO();
  const selectedDate=(me.role==="dispatcher" ? (dashboardDate||today) : (driverWorkDate||today));
  let list=(all||[]).filter(t=>t.trip_date===selectedDate);
  const q=dashboardSearch.trim().toLowerCase();
  if(q)list=list.filter(t=>[t.name,t.phone,t.pickup,t.dropoff,t.note,t.trip_date,formatDateVN(t.trip_date),t.driver?.name,t.driver?.phone,statusNames[t.status]||"",String(t.pickup_time||"").slice(0,5)].join(" " ).toLowerCase().includes(q));

  // Tài xế: giữ thứ tự thủ công trước khi đón; khi đã lên xe/đã trả thì đưa xuống cuối.
  // Nhấn "Nhận đón" chỉ đổi trạng thái received nên không làm thay đổi vị trí.
  const driverListSort=(a,b)=>{
    const rank=(t)=>{
      if(t.status==="failed_pickup")return 2;
      if(t.status==="picked"||t.status==="done")return 3;
      return 1;
    };
    const ra=rank(a),rb=rank(b);
    if(ra!==rb)return ra-rb;
    return String(a.pickup_time||"").localeCompare(String(b.pickup_time||""));
  };
  list.sort(driverListSort);
  const box=$("dashboardList");if(!box)return;

  // Gộp khách theo NGÀY + CHUYẾN. Điểm đón/trả của từng khách không làm tách chuyến.
  const byKey=new Map();
  list.forEach(t=>{
    const plan=getTripPlanForCustomer(t);
    const date=t.trip_date||today;
    const time=formatTime(t.pickup_time)||"Chưa có giờ";
    const key=plan?tripPlanKey({date,id:plan.id}):`fallback¦${date}¦${time}`;
    if(!byKey.has(key))byKey.set(key,{key,date,time,pickup:plan?.pickup||t.pickup||"",dropoff:plan?.dropoff||t.dropoff||"",name:plan?.name||`Chuyến ${time}`,trips:[]});
    byKey.get(key).trips.push(t);
  });

  const now=currentTimeHHMM();
  const toMinutes=(value)=>{const m=String(value||"").match(/(\d{1,2}):(\d{2})/);return m?Number(m[1])*60+Number(m[2]):NaN;};
  const nowMinutes=toMinutes(now);
  const isSelectedToday=selectedDate===today;
  const hasOpenCustomers=(g)=>g.trips.some(t=>!["picked","done","failed_pickup","cancel"].includes(String(t.status||"")));
  // Chỉ đánh dấu đang đến giờ trong khoảng 30 phút trước đến 120 phút sau giờ chạy.
  // Không giữ chuyến sáng ở trạng thái hiện tại vào buổi chiều chỉ vì còn khách chưa hoàn tất.
  const currentGroup=isSelectedToday?[...byKey.values()].filter(g=>{
    const tm=toMinutes(g.time);
    return hasOpenCustomers(g)&&Number.isFinite(tm)&&nowMinutes>=tm-30&&nowMinutes<=tm+120;
  }).sort((a,b)=>Math.abs(toMinutes(a.time)-nowMinutes)-Math.abs(toMinutes(b.time)-nowMinutes))[0]||null:null;
  const activeKey=currentGroup?.key||null;
  const groupRank=(g)=>{
    if(g.key===activeKey)return 0;
    if(!isSelectedToday)return 1;
    const tm=toMinutes(g.time);
    if(Number.isFinite(tm)&&tm>nowMinutes)return 1;
    return 2;
  };
  const groups=[...byKey.values()].sort((a,b)=>groupRank(a)-groupRank(b)||toMinutes(a.time)-toMinutes(b.time));

  const orderKey=(g)=>`driver-customer-order:${me?.id||"unknown"}:${g.date}:${g.key}`;
  const getSavedOrder=(g)=>{try{const raw=localStorage.getItem(orderKey(g));const arr=JSON.parse(raw||"[]");return Array.isArray(arr)?arr.map(String):[];}catch(e){return [];}};
  const orderCustomers=(g)=>{
    const saved=getSavedOrder(g);
    const pos=new Map(saved.map((id,i)=>[String(id),i]));
    const pending=g.trips.filter(t=>!["picked","done","failed_pickup","cancel"].includes(String(t.status||"")));
    const completed=g.trips.filter(t=>["picked","done"].includes(String(t.status||"")));
    const failed=g.trips.filter(t=>t.status==="failed_pickup");
    const byManual=(a,b)=>{
      const pa=pos.has(String(a.id))?pos.get(String(a.id)):100000;
      const pb=pos.has(String(b.id))?pos.get(String(b.id)):100000;
      return pa-pb||String(a.created_at||a.id).localeCompare(String(b.created_at||b.id));
    };
    pending.sort(byManual);
    failed.sort(byManual);
    completed.sort(byManual);
    return [...pending,...failed,...completed];
  };

  const html=groups.map(g=>{
    const totalPax=g.trips.reduce((x,t)=>x+(+t.passenger_count||0),0);
    const isActive=!!activeKey&&g.key===activeKey;
    const groupMinutes=toMinutes(g.time);
    const minutesUntil=Number.isFinite(groupMinutes)?groupMinutes-nowMinutes:Infinity;
    const isUpcomingSoon=isSelectedToday&&minutesUntil>=0&&minutesUntil<=120;
    const isPast=isSelectedToday&&!isActive&&Number.isFinite(groupMinutes)&&groupMinutes<nowMinutes-120;
    const dimClass=groups.length>1&&!isActive?"trip-dim":"";
    const timeClass=isUpcomingSoon?"trip-upcoming-soon":"";
    return `<div class="trip-day-group ${isActive?"trip-current":""} ${dimClass} ${isPast?"trip-past":""} ${timeClass}" data-trip-date="${esc(g.date||"")}" data-trip-time="${esc(g.time||"")}">
      <div class="trip-group-head">
        <div>
          <div class="trip-group-name">🚌 ${esc(String(g.name||"Chuyến").replace(/\s*\d{1,2}h\d{0,2}\s*$/i,"").trim()||"Chuyến")} <span class="trip-time-highlight">🕒 ${esc(g.time||"—")}</span> ${isActive?'<span class="current-trip-badge">ĐANG ĐẾN GIỜ</span>':(isUpcomingSoon?'<span class="current-trip-badge upcoming-trip-badge">SẮP CHẠY</span>':'')}</div>
        </div>
        <div class="trip-group-total-wrap">
          <div class="trip-group-total">👥 <b>${totalPax}</b><small> khách thực tế</small></div>
          ${me.role==="driver" && g.trips.some(t=>t.driver_id===me.id && t.status==="assigned")
            ? `<button class="btn primary receive-trip-btn" onclick="receiveTripGroup('${esc(g.date)}','${esc(g.time)}')">✓ NHẬN CHUYẾN</button>`
            : ""}
        </div>
      </div>
      <div class="trip-group-list${tripRevealClass(g.trips[0]||{})}" data-reveal-date="${esc(g.trips[0]?.trip_date||g.date||"")}" data-reveal-time="${esc(tripRevealInfo(g.trips[0]||{}).at||"")}">${orderCustomers(g).map(t=>card(t,g)).join("")}</div>
    </div>`;
  }).join("");

  box.innerHTML=html||`<p class="muted empty-waiting">Không có chuyến/khách cho ngày ${esc(formatDateVN(selectedDate))}.</p>`;
}

function moveDriverCustomer(id,direction,date,groupKey){
  if(me?.role!=="driver")return;
  const group=trips.filter(t=>t.driver_id===me.id&&t.trip_date===date&&getTripPlanForCustomer(t)&&tripPlanKey({date,id:getTripPlanForCustomer(t).id})===groupKey);
  const movable=group.filter(t=>!["picked","done","failed_pickup","cancel"].includes(String(t.status||"")));
  const index=movable.findIndex(t=>String(t.id)===String(id));
  if(index<0)return;
  const next=index+(direction==="up"?-1:1);
  if(next<0||next>=movable.length)return;
  const ids=movable.map(t=>String(t.id));
  [ids[index],ids[next]]=[ids[next],ids[index]];
  try{localStorage.setItem(`driver-customer-order:${me.id}:${date}:${groupKey}`,JSON.stringify(ids));}catch(e){}
  renderDashboardGroup(trips.filter(t=>t.driver_id===me.id));
}

function card(t,group=null){
  let mine=me.role==="driver"&&t.driver_id===me.id;
  let n=nextStatus[t.status];

  if(me.role==="driver"&&mine){
    // Luồng gọn cho tài xế: Nhận đón → Đã lên xe (hoàn tất).
    const isComplete=["picked","done"].includes(t.status);
    const nextDriverStatus=t.status==="assigned"?"received":(t.status==="received"||t.status==="arrived"?"picked":null);
    const receiveLabel=t.status==="assigned"?"NHẬN ĐÓN":(t.status==="received"||t.status==="arrived"?"ĐÃ LÊN XE":"");
    const receiveButton=nextDriverStatus
      ? `<button class="btn primary compact-btn driver-receive-btn" onclick="status(${t.id},'${nextDriverStatus}')">✓ ${receiveLabel}</button>`
      : (isComplete?`<span class="driver-complete-badge">✓ ĐÃ LÊN XE</span>`:"");
    const cancelChangeButton=["assigned","received","arrived"].includes(t.status)
      ? `<button class="btn danger compact-btn driver-cancel-change-btn" onclick="driverCancelChangeTrip(${t.id})">↪ Hủy/Đổi</button>`
      : "";
    const failClass=t.status==="failed_pickup"?" driver-failed-trip":"";
    // Không hiển thị nhãn "Tài xế đã nhận/Đã phân công" trên giao diện tài xế.
    const boardedDim=t.status==="picked"||t.status==="done";
    return `<div class="trip compact-trip driver-compact-trip${failClass}${boardedDim?" customer-boarded-dim":""}">
      <div class="driver-customer-one-line">
        <div class="driver-one-pickup" title="${esc(t.pickup||"")}">📍 <b>${esc(t.pickup||"Chưa có điểm đón")}</b></div>
        <div class="driver-one-pax">👥 <b>${+t.passenger_count||0}</b></div>
        <div class="driver-one-fare">💵 Thu: <b>${(Number(t.fare)||0).toLocaleString("vi-VN")}đ</b></div>
        <button class="btn ghost compact-btn driver-call-btn" aria-label="Gọi khách ${esc(t.name||"")}" type="button" onclick="location.href='tel:${esc(t.phone||"")}'">📞 Gọi</button>
        <div class="driver-one-main-action">${receiveButton}</div>
        ${cancelChangeButton}
      </div>
    </div>`;
  }

  const action=me.role==="dispatcher"
    ?`<button class="btn ghost compact-btn dispatcher-edit-btn" onclick="editTrip(${t.id})">✏️ Sửa</button>
      <button class="btn ghost compact-btn dispatcher-assign-btn" onclick="assign(${t.id})">${t.driver_id?"Đổi tài xế":"Phân công"}</button>
      <button class="btn danger compact-btn dispatcher-cancel-btn" onclick="dispatcherCancelTrip(${t.id})">✕ Hủy khách</button>
`
    :"";
  const dispatcherSort=me.role==="dispatcher"&&Number.isInteger(group?.dispatcherIndex)
    ?`<div class="customer-sort-actions"><button class="btn ghost compact-btn" title="Đưa khách lên" ${group.dispatcherIndex===0?"disabled":""} onclick="moveDispatcherCustomer('${esc(t.id)}','up')">↑</button><button class="btn ghost compact-btn" title="Đưa khách xuống" ${group.dispatcherIndex===group.dispatcherLength-1?"disabled":""} onclick="moveDispatcherCustomer('${esc(t.id)}','down')">↓</button></div>`
    :"";

  const selectBox=me.role==="dispatcher"
    ?`<label class="customer-select" title="Chọn khách"><input type="checkbox" data-trip-select="${esc(t.id)}" ${dashboardSelectedIds.has(String(t.id))?"checked":""} onchange="toggleDashboardSelection('${esc(t.id)}',this.checked)"><span></span></label>`
    :"";

  const dispatcherBoardedDim=me.role==="dispatcher"&&["picked","done"].includes(String(t.status||""));
  return `<div class="trip compact-trip dispatcher-trip-card${dispatcherBoardedDim?" customer-boarded-dim":""}">
    <div class="customer-one-row customer-dispatcher-row">
      ${selectBox}
      <div class="customer-name" title="${esc(t.name)} · ${esc(formatDateVN(t.trip_date))}">${esc(t.name)}</div>
      <div class="customer-pickup" title="${esc(t.pickup||"")}"><span>📍</span> ${esc(t.pickup||"")}</div>
      <div class="customer-dropoff" title="${esc(t.dropoff||"")}"><span>🏁</span> ${esc(t.dropoff||"")}</div>
      <div class="customer-assigned-driver" title="${esc(t.driver?.name||"Chưa phân công")}">🚐 ${esc(t.driver?.name||"Chưa phân công")}</div>
      <div class="customer-pax">👥 <b>${+t.passenger_count||0}</b></div>
      ${dispatcherSort}
      <div class="customer-fare">💵 ${(Number(t.fare)||0).toLocaleString("vi-VN")}đ</div>
      <div class="compact-status"><span class="badge ${esc(t.status)}">${esc(t.status==="picked"?"Đã đón khách":(statusNames[t.status]||t.status||""))}</span></div>
      <div class="compact-actions">${action}</div>
    </div>
  </div>`;
}

function saveFixedTripTemplates(){
  localStorage.setItem("trungchuyen_fixed_trip_templates",JSON.stringify(fixedTripTemplates));
  // Lưu lên Supabase để tài khoản điều hành và tài xế dùng chung một danh sách.
  if(sb && me){
    const rows=fixedTripTemplates.map(x=>({id:String(x.id),time:x.time,name:x.name,pickup:x.pickup,dropoff:x.dropoff,updated_at:new Date().toISOString()}));
    (async()=>{
      const {data:remote,error:readError}=await sb.from("fixed_trip_templates").select("id");
      if(readError){console.warn("Không đọc được chuyến dùng chung:",readError.message);return;}
      if(rows.length){
        const {error}=await sb.from("fixed_trip_templates").upsert(rows,{onConflict:"id"});
        if(error){console.error("Không lưu được chuyến dùng chung:",error.message);return;}
      }
      const keep=new Set(rows.map(x=>String(x.id)));
      const remove=(remote||[]).map(x=>String(x.id)).filter(id=>!keep.has(id));
      if(remove.length){
        const {error}=await sb.from("fixed_trip_templates").delete().in("id",remove);
        if(error)console.error("Không xóa được chuyến dùng chung:",error.message);
      }
    })();
  }
}

function fixedTripForDate(date,id){const f=fixedTripTemplates.find(x=>String(x.id)===String(id));if(!f)return null;return {...f,date,key:tripPlanKey({date,id:f.id})};}

function ensureFixedTripPlans(){const dates=new Set(trips.map(t=>t.trip_date).filter(Boolean));dates.add(todayISO());let changed=false;dates.forEach(date=>fixedTripTemplates.forEach(f=>{const x=fixedTripForDate(date,f.id);if(x&&!tripPlans.some(v=>v.key===x.key)){tripPlans.push(x);changed=true;}}));if(changed)saveTripPlans();}

function isPastTripForBooking(date,time){if(!date||!time)return false;const today=todayISO();if(String(date)<today)return true;if(String(date)>today)return false;return String(time).slice(0,5)<=currentTimeHHMM();}

function normalizePhoneDigits(value){
  let digits=String(value||"").replace(/\D/g,"");
  if(digits.startsWith("84")&&digits.length===11)digits="0"+digits.slice(2);
  return digits;
}
function validatePhone10(value){return /^0\d{9}$/.test(normalizePhoneDigits(value));}

function handlePhonePaste(event){
  const el=event?.target;
  if(!el || !(el.type==="tel" || el.id==="p" || /phone|telefono|sdt/i.test(el.id||"") || /^bookingPhone-/.test(el.id||"")))return;
  const text=event.clipboardData?.getData("text") || "";
  const phone=extractPhoneFromClipboardText(text);
  if(!phone)return; // let normal paste occur if clipboard text isn't a phone number
  event.preventDefault();
  el.value=phone;
  el.dispatchEvent(new Event("input",{bubbles:true}));
  el.dispatchEvent(new Event("change",{bubbles:true}));
  if(el.id==="p")lookupCustomerByPhone(phone);
}
document.addEventListener("paste",handlePhonePaste,true);

function quickPhoneInput(el){
  normalizeBookingPhoneInput(el);
  clearTimeout(window.quickPhoneLookupTimer);
  if(String(el?.value||"").length===10){
    window.quickPhoneLookupTimer=setTimeout(()=>lookupCustomerByPhone(el.value),180);
  }
}
function extractPhoneFromClipboardText(text){
  const raw=String(text||"");
  const matches=raw.match(/(?:\+?84|0)[\s().-]*[0-9][0-9\s().-]{7,15}/g)||[];
  for(const item of matches){
    let digits=item.replace(/\D/g,"");
    if(digits.startsWith("84")&&digits.length===11)digits="0"+digits.slice(2);
    if(/^0\d{9}$/.test(digits))return digits;
  }
  // Không cắt còn 10 số trước khi xử lý đầu số +84, vì sẽ làm sai số điện thoại.
  const digits=raw.replace(/\D/g,"");
  if(digits.startsWith("84")&&digits.length===11){
    const local="0"+digits.slice(2);
    if(/^0\d{9}$/.test(local))return local;
  }
  if(/^0\d{9}$/.test(digits))return digits;
  return "";
}

async function applyIncomingPhone(phone){
  const input=$("p");
  if(!input||!phone)return false;
  input.value=phone;
  normalizeBookingPhoneInput(input);
  await lookupCustomerByPhone(phone);
  input.focus();
  return true;
}

async function pasteIncomingPhone(showAlert=true){
  const input=$("p");
  try{
    if(!navigator.clipboard?.readText)throw new Error("Thiết bị không hỗ trợ đọc clipboard");
    const text=await navigator.clipboard.readText();
    const phone=extractPhoneFromClipboardText(text);
    if(!phone)throw new Error("Không tìm thấy số điện thoại");
    await applyIncomingPhone(phone);
    return true;
  }catch(e){
    if(input)input.focus();
    if(showAlert)alert("Hãy sao chép số điện thoại cuộc gọi, sau đó bấm nút 📋 để dán.");
    return false;
  }
}

async function autoPasteIncomingPhone(){
  const input=$("p");
  if(!input||String(input.value||"").trim())return;
  // Trình duyệt chỉ cho đọc clipboard khi người dùng vừa mở form hoặc đã cấp quyền.
  // Nếu không được cấp quyền, người dùng vẫn có thể bấm nút 📋.
  await pasteIncomingPhone(false);
}

async function lookupCustomerByPhone(value){
  const phone=normalizePhoneDigits(value);
  if(phone.length!==10||!sb)return;
  try{
    const r=await sb.from("customer_profiles").select("phone,name,pickup,dropoff,note").eq("phone",phone).maybeSingle();
    if(r.error)return;
    const c=r.data;if(!c)return;
    if($("n") && !$("n").value) $("n").value=c.name||"";
    if($("pickup") && !$("pickup").value) $("pickup").value=c.pickup||"";
    if($("dropoff") && !$("dropoff").value) $("dropoff").value=c.dropoff||"";
    if($("no") && !$("no").value) $("no").value=c.note||"";
    if($("customerSuggest")) $("customerSuggest").innerHTML=`✓ Đã tìm thấy thông tin khách cũ: <b>${esc(c.name||"")}</b>`;
  }catch(e){console.warn("customer lookup",e)}
}

// Kiểm tra ngắn gọn số điện thoại đã đặt đúng ngày + chuyến đang chọn hay chưa. Không hiển thị lịch sử cũ.
const bookingHistoryTimers={};
function refreshBookingHistoryForAll(){
  bookingRows.forEach((r,i)=>{const el=document.getElementById(`bookingPhone-${i}`);if(el&&normalizePhoneDigits(el.value).length===10)lookupBookingPhone(i,el);});
}
async function lookupBookingPhone(index,input){
  const phone=normalizePhoneDigits(input?.value||"");
  updateBookingRow(index,"phone",input?.value||"");
  const host=document.getElementById(`bookingHistory-${index}`);
  if(!host)return;
  clearTimeout(bookingHistoryTimers[index]);
  if(phone.length!==10){host.innerHTML='<span class="muted">Nhập đủ 10 số để kiểm tra trùng.</span>';return;}
  const date=$("d")?.value||todayISO();
  const selectedPlan=fixedTripTemplates.find(x=>String(x.id)===String($("plan")?.value||""));
  if(!selectedPlan){host.innerHTML='<span class="muted">Chọn ngày và chuyến để kiểm tra số đã đặt.</span>';return;}
  host.innerHTML='<span class="muted">Đang kiểm tra…</span>';
  bookingHistoryTimers[index]=setTimeout(async()=>{
    try{
      const q=await sb.from("trips").select("id,phone,pickup_time,status").eq("phone",phone).eq("trip_date",date).limit(100);
      if(q.error)throw q.error;
      const time=String(selectedPlan.time||"").slice(0,5);
      const duplicate=(q.data||[]).some(x=>String(x.pickup_time||"").slice(0,5)===time&&x.status!=="cancel");
      host.innerHTML=duplicate?'<b class="booking-history-duplicate">⚠ ĐÃ ĐẶT SỐ NÀY Ở CHUYẾN ĐANG CHỌN</b>':'<b class="booking-history-available">✓ CHƯA ĐẶT CHUYẾN NÀY</b>';
      host.dataset.duplicate=duplicate?"1":"0";
    }catch(err){host.innerHTML='<span class="booking-history-error">Không kiểm tra được. Vui lòng thử lại.</span>';host.dataset.duplicate="error";console.warn("booking duplicate check",err);}
  },180);
}

async function saveCustomerProfile(phone,name,pickup,dropoff,note){
  if(!validatePhone10(phone))return;
  try{await sb.from("customer_profiles").upsert({phone,name,pickup,dropoff,note,updated_at:new Date().toISOString()},{onConflict:"phone"});}catch(e){console.warn("customer profile",e)}
}

function clearGeo(field){const a=$(field+"Lat"),b=$(field+"Lng");if(a)a.value="";if(b)b.value="";}

function debounceGeo(field,value){clearTimeout(geoTimers[field]);geoTimers[field]=setTimeout(()=>geocodeAddress(field,value),450);}

function updatePlanBookingAvailability(){const date=$("d")?.value,sel=$("plan");if(!sel)return;[...sel.options].forEach(o=>{if(!o.value)return;const f=fixedTripTemplates.find(x=>String(x.id)===String(o.value));const past=f&&isPastTripForBooking(date,f.time);o.disabled=!!past;o.textContent=f?`${f.time} · ${f.name}${past?" · ĐÃ QUA":""}`:o.textContent;});if(sel.value){const f=fixedTripTemplates.find(x=>String(x.id)===String(sel.value));if(f&&isPastTripForBooking(date,f.time)){sel.value="";if($("routeHint"))$("routeHint").innerHTML="⚠️ Không thể thêm khách vào chuyến đã qua. Vui lòng chọn chuyến còn lại.";}}}
let bookingRows=[{phone:"",pickup:"",count:1,fare:0}];
function addBookingRow(){bookingRows.push({phone:"",pickup:$('pickup')?.value||"",count:1,fare:0});renderBookingRows();requestAnimationFrame(()=>{const el=document.getElementById(`bookingPhone-${bookingRows.length-1}`);if(el){el.focus();el.scrollIntoView({behavior:"smooth",block:"center"});}});}
function removeBookingRow(i){if(bookingRows.length<=1)return;bookingRows.splice(i,1);renderBookingRows();}
function updateBookingRow(i,key,value){if(!bookingRows[i])return;bookingRows[i][key]=value;}
function renderBookingRows(){
  const host=$("bookingRowsHost");if(!host)return;
  host.innerHTML=bookingRows.map((r,i)=>`<div class="booking-customer-row">
    <div class="booking-row-head"><b>👤 Khách ${i+1}</b>${bookingRows.length>1?`<button type="button" class="btn ghost compact-btn" onclick="removeBookingRow(${i})">✕ Xóa</button>`:""}</div>
    <div class="booking-row-grid">
      <div class="field"><label>📞 Số điện thoại</label><input id="bookingPhone-${i}" type="tel" inputmode="tel" maxlength="20" placeholder="0xxxxxxxxx hoặc +84xxxxxxxxx" value="${esc(r.phone||"")}" oninput="lookupBookingPhone(${i},this);quickPhoneInput(this)" required></div>
      <div class="field"><label>📍 Điểm đón</label><input id="bookingPickup-${i}" placeholder="Điểm đón riêng của khách" value="${esc(r.pickup||"")}" oninput="updateBookingRow(${i},'pickup',this.value)" required></div>
      <div id="bookingHistory-${i}" class="booking-history-inline"><span class="muted">Chọn chuyến và nhập đủ số điện thoại để kiểm tra.</span></div>
      <div class="field"><label>👥 Số lượng khách</label><input type="number" min="1" value="${Number(r.count)||1}" oninput="updateBookingRow(${i},'count',Math.max(1,Number(this.value)||1))" required></div>
      <div class="field"><label>💵 Giá vé cả đơn (VNĐ)</label><input type="number" min="0" step="1000" value="${Number(r.fare)||0}" oninput="updateBookingRow(${i},'fare',Math.max(0,Number(this.value)||0))" placeholder="Nhập tổng tiền cần thu"></div>
    </div>
  </div>`).join("");
}
function addTrip(){
  ensureFixedTripPlans();
  const date=todayISO();
  bookingRows=[{phone:"",pickup:"",count:1,fare:0}];
  bookingLocationTarget="pickup";
  $("content").innerHTML=`<div class="card booking-form-card quick-booking-card">
    <div class="booking-form-head"><div><h3>＋ Thêm khách</h3><span class="muted">Có thể thêm nhiều khách cùng một chuyến.</span></div></div>
    <form onsubmit="createTrip(event)">
      <div class="booking-grid quick-booking-grid">
        <div class="field field-trip"><label>🚌 Chuyến</label><select id="plan" class="driver-select" required onchange="fillPlanRoute();updatePlanBookingAvailability();refreshBookingHistoryForAll()"><option value="">-- Chọn chuyến --</option>${fixedTripTemplates.map(x=>`<option value="${esc(x.id)}">${esc(x.time)} · ${esc(x.name)}</option>`).join("")}</select></div>
        <div class="field field-date"><label>📅 Ngày</label><input id="d" type="date" value="${date}" required onchange="updatePlanBookingAvailability();refreshBookingHistoryForAll()"></div>
        <div class="field field-driver-assign"><label>🚐 Gán tài xế</label><select id="driverAssign" class="driver-select"><option value="">⏳ Điều hành phân công (mặc định)</option>${(()=>{const list=[...(drivers||[])];if(me?.role==="driver"&&!list.some(d=>String(d.id)===String(me.id)))list.unshift({id:me.id,name:me.name||"Tài xế đang đăng nhập",phone:me.phone||"",active:true});return list.filter(d=>d.active!==false).sort((a,b)=>driverDisplayName(a).localeCompare(driverDisplayName(b),"vi")).map(d=>`<option value="${esc(d.id)}">${String(d.id)===String(me?.id)?"🙋 ":"🚐 "}${esc(driverDisplayName(d))}${String(d.id)===String(me?.id)?" (Tôi)":""}${d.phone?" · "+esc(d.phone):""}</option>`).join("")})()}</select></div>
        <div class="field field-excel-import"><label>📊 Nhập nhanh bằng Excel</label><button type="button" class="btn ghost" onclick="document.getElementById('bookingExcelFile').click()">📥 Chọn file Excel</button><input id="bookingExcelFile" type="file" accept=".xlsx,.xls,.csv" hidden onchange="importBookingExcel(this)"><small class="muted">Cột: Số điện thoại, Điểm đón, Số lượng, Giá vé · <a href="#" onclick="downloadBookingExcelTemplate();return false">Tải file mẫu</a></small></div>
      </div>
      <div id="bookingRowsHost"></div>
      <div class="actions"><button type="button" class="btn ghost" onclick="addBookingRow()">＋ Thêm khách tiếp theo</button></div>
      <input type="hidden" id="dropoff"><input type="hidden" id="dropoffLat"><input type="hidden" id="dropoffLng">
      <div class="actions booking-actions"><button type="button" class="btn ghost" onclick="dashboard()">Hủy</button><button class="btn primary">✓ Lưu tất cả khách</button></div>
    </form>
  </div>`;
  renderBookingRows();
}

function fillPlanRoute(){const id=$("plan")?.value,f=fixedTripTemplates.find(x=>String(x.id)===String(id));if(!f)return;if($("pickup"))$("pickup").value=f.pickup||"";if($("dropoff"))$("dropoff").value=f.dropoff||"";if($("routeHint"))$("routeHint").innerHTML=`🚌 <b>${esc(f.time)} · ${esc(f.name)}</b> · Có thể chỉnh điểm đón/trả riêng cho khách.`;}
async function ensureXLSX(){
  if(window.XLSX)return window.XLSX;
  if(window.__xlsxLoading)return window.__xlsxLoading;
  window.__xlsxLoading=new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
    s.onload=()=>window.XLSX?resolve(window.XLSX):reject(new Error("Không tải được thư viện Excel"));
    s.onerror=()=>reject(new Error("Không tải được thư viện đọc Excel. Bạn có thể lưu file thành CSV rồi nhập lại."));
    document.head.appendChild(s);
  });
  return window.__xlsxLoading;
}
async function importBookingExcel(input){
  const file=input?.files?.[0];if(!file)return;
  try{
    let rows=[];
    if(/\.csv$/i.test(file.name)){
      const text=await file.text();
      const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim());
      const parseLine=line=>{const out=[];let cur="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){cur+='"';i++;}else q=!q;}else if(c===","&&!q){out.push(cur.trim());cur="";}else cur+=c;}out.push(cur.trim());return out;};
      const head=parseLine(lines.shift()||"").map(x=>x.toLowerCase());
      rows=lines.map(line=>{const a=parseLine(line),o={};head.forEach((h,i)=>o[h]=a[i]||"");return o;});
    }else{
      const XLSX=await ensureXLSX();
      const data=await file.arrayBuffer(),wb=XLSX.read(data,{type:"array"});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      rows=XLSX.utils.sheet_to_json(sheet,{defval:""});
    }
    const normHead=s=>String(s||"").trim().toLowerCase().replace(/[\s_]+/g,"");
    const pick=(o,keys)=>{const wanted=keys.map(normHead);const k=Object.keys(o).find(x=>wanted.includes(normHead(x)));return k?o[k]:"";};
    const mapped=rows.map(o=>{
      const phone=extractPhoneFromClipboardText(String(pick(o,["số điện thoại","sdt","phone","điện thoại","so dien thoai"])));
      const pickup=String(pick(o,["điểm đón","nơi đón","pickup","diem don"])).trim();
      const count=Number(pick(o,["số lượng","số khách","quantity","count"])||1);
      const fare=Number(String(pick(o,["giá vé","giá vé cả đơn","fare","tổng tiền","tong tien"])||0).replace(/[^0-9.-]/g,""))||0;
      return {phone,pickup,count:Number.isFinite(count)&&count>0?Math.floor(count):1,fare};
    }).filter(x=>x.phone||x.pickup);
    const bad=mapped.filter(x=>!validatePhone10(x.phone)||!x.pickup);
    if(!mapped.length)throw new Error("Không tìm thấy dữ liệu. File cần có cột Số điện thoại, Điểm đón, Số lượng, Giá vé.");
    if(bad.length)throw new Error(`${bad.length} dòng thiếu số điện thoại hợp lệ hoặc điểm đón. Hãy sửa file rồi nhập lại.`);
    bookingRows=mapped;
    renderBookingRows();
    alert(`Đã đọc ${mapped.length} khách từ Excel. Hãy kiểm tra lại trước khi bấm Lưu tất cả khách.`);
  }catch(e){alert(e.message||"Không đọc được file Excel.");}
  finally{if(input)input.value="";}
}
function downloadBookingExcelTemplate(){
  const csv="Số điện thoại,Điểm đón,Số lượng,Giá vé\n0981234567,Thanh Hóa,1,100000\n";
  const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="Mau_nhap_khach_GoHaiTien.csv";a.click();URL.revokeObjectURL(url);
}

async function createTrip(e){
  if(me?.role!=="dispatcher"&&me?.role!=="driver")return alert("Tài khoản không có quyền thêm khách.");
  e.preventDefault();
  ensureFixedTripPlans();
  const date=$("d").value, planId=$("plan")?.value||null, plan=fixedTripForDate(date,planId);
  if(!plan)return alert("Vui lòng chọn chuyến cố định.");
  if(isPastTripForBooking(date,plan.time))return alert(`Không thể thêm khách vào chuyến ${formatTime(plan.time)} vì chuyến đã qua.`);
  if(!bookingRows.length)return alert("Vui lòng thêm ít nhất một khách.");
  const requestedDriver=$("driverAssign")?.value||"";
  const assignedDriver=requestedDriver||null;
  const invalid=bookingRows.findIndex(r=>!validatePhone10(r.phone)||!String(r.pickup||"").trim()||!Number.isInteger(Number(r.count))||Number(r.count)<1);
  if(invalid>=0)return alert(`Vui lòng kiểm tra đầy đủ thông tin Khách ${invalid+1}: số điện thoại hợp lệ 10 số, điểm đón và số lượng.`);
  // Chuẩn hóa số điện thoại: bỏ dấu cách, dấu chấm, gạch ngang và ký tự không phải số.
  const normalizedPhones=bookingRows.map(r=>normalizePhoneDigits(r.phone));
  const seen=new Set();
  for(let i=0;i<normalizedPhones.length;i++){
    const phone=normalizedPhones[i];
    if(seen.has(phone))return alert(`⚠️ Số điện thoại ${phone} đã được nhập ở Khách ${normalizedPhones.indexOf(phone)+1} trong cùng chuyến. Mỗi số điện thoại chỉ được đặt một lần.`);
    seen.add(phone);
  }
  const existingResult=await sb.from("trips").select("id,phone,trip_date,pickup_time").eq("trip_date",date);
  if(existingResult.error)return alert(`Không thể kiểm tra số điện thoại trùng: ${existingResult.error.message}. Vui lòng thử lại, chưa lưu khách.`);
  // Tương thích CSDL chưa có trips.trip_plan_key: so sánh theo ngày và giờ chuyến.
  const existing=(existingResult.data||[]).filter(t=>String(t.pickup_time||"").slice(0,5)===String(plan.time||"").slice(0,5)&&String(t.status||"")!=="cancel");
  const duplicate=normalizedPhones.find(phone=>existing.some(t=>normalizePhoneDigits(t.phone)===phone));
  if(duplicate)return alert(`⚠️ Số điện thoại ${duplicate} đã đặt ghế ở chuyến ${formatTime(plan.time)} ngày ${formatDateVN(date)}. Không thể thêm trùng số điện thoại trên cùng chuyến.`);
  const now=new Date().toISOString();
  // Lưu cả danh sách trong một request thay vì chờ từng khách lần lượt.
  const payloads=bookingRows.map(r=>{
    const phone=normalizePhoneDigits(r.phone),pickup=String(r.pickup).trim(),count=Number(r.count);
    return {name:`Khách ${phone.slice(-4)}`,phone,passenger_count:count,fare:Number(r.fare)||0,trip_date:date,pickup_time:plan.time,pickup,dropoff:plan.dropoff||"",pickup_lat:null,pickup_lng:null,dropoff_lat:null,dropoff_lng:null,note:"",trip_plan_key:plan.key,driver_id:assignedDriver,status:assignedDriver?"assigned":"wait",created_by:me.id};
  });
  let result=await sb.from("trips").insert(payloads);
  if(result.error&&String(result.error.message||"").includes("trip_plan_key")){
    const fallback=payloads.map(({trip_plan_key,...row})=>row);
    result=await sb.from("trips").insert(fallback);
  }
  if(result.error){alert(`Chưa lưu được khách: ${result.error.message}`);return;}
  const savedRows=payloads;
  // Báo kết quả ngay sau khi dữ liệu chuyến đã được lưu. Hồ sơ và thông báo chạy nền,
  // tránh khiến người dùng phải chờ các thao tác phụ cho từng khách.
  alert(`Đã thêm ${savedRows.length||payloads.length} khách cùng chuyến.`);
  Promise.allSettled(savedRows.map(row=>saveCustomerProfile(row.phone,"",row.pickup,plan.dropoff||"","")));
  const pt=`${me.role==='driver'?`Tài xế ${me.name||""} vừa thêm khách`:`Điều hành vừa thêm khách`} · ${formatTime(plan.time)} · ${savedRows.length||payloads.length} khách.`;
  sendPushToRole('dispatcher',pt,null,me.id).catch(err=>console.warn("Thông báo điều hành:",err));
  if(assignedDriver&&String(assignedDriver)!==String(me.id)){
    sendPushToDriver(assignedDriver,`Bạn vừa được gán ${savedRows.length||payloads.length} khách mới · ${plan.time}.`,null).catch(err=>console.warn("Thông báo tài xế:",err));
  }
  await refresh();dashboard();
}

function editTrip(id){
  if(me?.role!=="dispatcher")return alert("Tài xế không có quyền sửa đặt vé từ danh sách điều hành.");
  const t=trips.find(x=>x.id===id);if(!t)return;
  const date=t.trip_date||todayISO();
  const plan=resolveTemplateForTrip(t);
  const selected=fixedTripTemplates.slice().sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  const selectedId=plan?.id||"";
  $("content").innerHTML=`<div class="card"><div class="waiting-list-head"><div><h3>✏️ Sửa đặt vé</h3><span class="muted">Cập nhật thông tin khách, ngày, chuyến và điểm đón/trả.</span></div><button class="btn ghost" onclick="dashboard()">← Quay lại</button></div><form onsubmit="saveTripEdit(event,${id})"><div class="booking-grid edit-booking-grid"><div class="field field-trip"><label>🚌 Chuyến</label><select id="plan" class="driver-select" required>${selected.map(x=>`<option value="${esc(x.id)}" ${String(x.id)===String(selectedId)?"selected":""}>${esc(x.time)} · ${esc(x.name)} · ${esc(x.pickup)} → ${esc(x.dropoff)}</option>`).join("")}</select></div><div class="field"><label>📅 Ngày</label><input id="d" type="date" value="${esc(date)}" required></div><div class="field"><label>👤 Tên khách</label><input id="n" value="${esc(t.name)}" required></div><div class="field"><label>📞 Số điện thoại</label><input id="p" value="${esc(t.phone)}" inputmode="numeric" pattern="0[0-9]{9}" maxlength="10" minlength="10" oninput="normalizeBookingPhoneInput(this)" required></div><div class="field"><label>📍 Điểm đón</label><input id="pickup" value="${esc(t.pickup||"")}" required></div><div class="field"><label>🏁 Điểm trả</label><input id="dropoff" value="${esc(t.dropoff||"")}" required></div><div class="field"><label>👥 Số khách thực tế</label><input id="c" type="number" min="1" value="${+t.passenger_count||1}" required></div><div class="field"><label>📝 Ghi chú</label><input id="no" value="${esc(t.note||"")}"></div></div><div class="booking-route-hint">Chuyến là dữ liệu liên kết chính. Điểm đón/trả có thể khác nhau theo từng khách.</div><div class="actions"><button type="button" class="btn ghost" onclick="dashboard()">Hủy</button><button class="btn primary">✓ Lưu thay đổi</button></div></form></div>`;
}

async function saveTripEdit(e,id){
  e.preventDefault();
  const t=trips.find(x=>x.id===id);if(!t)return;
  const date=$("d").value,planId=$("plan").value,plan=fixedTripTemplates.find(x=>String(x.id)===String(planId));
  if(!plan)return alert("Vui lòng chọn chuyến.");
  const phone=normalizePhoneDigits($("p").value);if(!validatePhone10(phone))return alert("Số điện thoại phải đủ 10 số và bắt đầu bằng số 0.");
  const dupQ=await sb.from("trips").select("id,phone,trip_date,pickup_time").eq("trip_date",date).neq("id",id);
  if(dupQ.error)return alert(`Không thể kiểm tra số điện thoại trùng: ${dupQ.error.message}. Vui lòng thử lại.`);
  // Không phụ thuộc cột trip_plan_key để tương thích schema hiện tại.
  const dup=(dupQ.data||[]).find(x=>String(x.pickup_time||"").slice(0,5)===String(plan.time||"").slice(0,5)&&normalizePhoneDigits(x.phone)===phone);
  if(dup)return alert(`⚠️ Số điện thoại ${phone} đã đặt ghế ở chuyến ${formatTime(plan.time)} ngày ${formatDateVN(date)}.`);
  const payload={name:$("n").value.trim(),phone,passenger_count:+$("c").value,trip_date:date,pickup_time:plan.time,pickup:$("pickup").value.trim(),dropoff:$("dropoff").value.trim(),note:$("no").value.trim()};
  if("trip_plan_key" in t||t.trip_plan_key!==undefined)payload.trip_plan_key=tripPlanKey({date,id:plan.id});
  let {error}=await sb.from("trips").update(payload).eq("id",id);
  if(error&&String(error.message||"").includes("trip_plan_key")){delete payload.trip_plan_key;error=(await sb.from("trips").update(payload).eq("id",id)).error;}
  if(error)alert(error.message);else{await saveCustomerProfile(phone,payload.name,payload.pickup,payload.dropoff,payload.note);await refresh();dashboard();}
}

async function dispatcherCancelTrip(id){
  if(me?.role!=="dispatcher")return;
  const t=trips.find(x=>String(x.id)===String(id));
  if(!t)return;
  if(["done","cancel","failed_pickup"].includes(t.status))return alert("Khách đã kết thúc hoặc đã hủy.");
  if(!confirm(`Xác nhận điều hành hủy khách ${t.name||"này"}?`))return;
  const {error}=await sb.from("trips").update({status:"cancel"}).eq("id",id);
  if(error)return alert(error.message);
  const h=await sb.from("status_history").insert({trip_id:id,status:"cancel",user_id:me.id});
  if(h.error)console.warn("Không ghi được lịch sử hủy:",h.error);
  if(t.driver_id)await sendPushToDriver(t.driver_id,`Điều hành vừa hủy khách ${t.name||"Khách"}.`,id);
  await refresh();dashboard();
}

async function deleteTrip(id){const t=trips.find(x=>x.id===id);if(!t)return;if(!confirm(`Xóa đặt vé của ${t.name||"khách này"}?\n\nDữ liệu sẽ bị xóa khỏi danh sách.`))return;const {error}=await sb.from("trips").delete().eq("id",id);if(error)alert(error.message);else{await refresh();dashboard()}}
function customerReport(){
  if(me?.role!=="dispatcher")return alert("Chỉ điều hành được xem báo cáo khách hàng.");
  const today=todayISO();
  $("content").innerHTML=`<div class="card customer-report-page">
    <div class="waiting-list-head"><div><h3>📊 Báo cáo khách hàng</h3><span class="muted">Phân tích khách hàng, tần suất đặt vé và điểm đón theo thời gian.</span></div><button class="btn ghost" onclick="dashboard()">← Quay lại</button></div>
    <div class="customer-report-filters"><label>Từ ngày<input id="crFrom" type="date" value="${today.slice(0,8)}01"></label><label>Đến ngày<input id="crTo" type="date" value="${today}"></label><label>Tìm khách / SĐT<input id="crSearch" placeholder="Nhập tên hoặc số điện thoại"></label><label>Trạng thái<select id="crStatus"><option value="">Tất cả trạng thái</option>${Object.entries(statusNames).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("")}</select></label><button class="btn primary" onclick="loadCustomerReport()">Xem báo cáo</button></div>
    <div id="customerReportResult"><p class="muted">Đang tải báo cáo...</p></div>
  </div>`;
  loadCustomerReport();
}
function customerReportPhoneKey(v){
  let p=String(v||"").replace(/\D/g,"");
  if(p.startsWith("84"))p="0"+p.slice(2);
  return p;
}
async function loadCustomerReport(){
  const host=$("customerReportResult");if(!host)return;
  host.innerHTML='<p class="muted">Đang tổng hợp dữ liệu khách hàng...</p>';
  const from=$("crFrom")?.value||"2000-01-01",to=$("crTo")?.value||todayISO(),q=String($("crSearch")?.value||"").trim().toLowerCase(),st=$("crStatus")?.value||"";
  try{
    // Lấy cả lịch sử để xác định khách mới/cũ chính xác, sau đó thống kê trong khoảng ngày đã chọn.
    const r=await sb.from("trips").select("id,name,phone,trip_date,pickup_time,pickup,dropoff,passenger_count,status,driver_id,fare").gte("trip_date","2000-01-01").lte("trip_date",to).order("trip_date",{ascending:false}).order("pickup_time",{ascending:false}).limit(20000);
    if(r.error)throw r.error;
    const allRows=r.data||[];
    let rows=allRows.filter(x=>String(x.trip_date||"")>=from&&String(x.trip_date||"")<=to);
    if(q)rows=rows.filter(x=>[x.name,x.phone,x.pickup,x.dropoff].join(" ").toLowerCase().includes(q));
    if(st)rows=rows.filter(x=>x.status===st);
    const activeRows=rows.filter(x=>x.status!=="cancel");
    const keyOf=x=>customerReportPhoneKey(x.phone)||("no-phone-"+x.id);
    const groups=new Map();
    for(const x of activeRows){const k=keyOf(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x);}
    const allHistory=new Map();
    for(const x of allRows){if(x.status==="cancel")continue;const k=keyOf(x);if(!allHistory.has(k))allHistory.set(k,[]);allHistory.get(k).push(x);}
    const customers=[...groups.entries()].map(([key,bookings])=>{
      const history=allHistory.get(key)||bookings;
      const first=history.reduce((m,x)=>!m||String(x.trip_date)<String(m)?x.trip_date:m,null);
      return {key,bookings,first,customer:bookings[0]};
    });
    const total=customers.length;
    const newCustomers=customers.filter(c=>String(c.first)>=from&&String(c.first)<=to);
    const oldCustomers=customers.filter(c=>String(c.first)<from);
    const returning=customers.filter(c=>c.bookings.length>=2);
    const pax=activeRows.reduce((n,x)=>n+(Number(x.passenger_count)||0),0);
    const fare=activeRows.reduce((n,x)=>n+(Number(x.fare)||0),0);
    const done=rows.filter(x=>["picked","done"].includes(x.status)).length,notDone=rows.filter(x=>["wait","assigned","received","arrived"].includes(x.status)).length,cancel=rows.filter(x=>x.status==="cancel").length;
    const buckets=[
      {id:"once",label:"Đặt 1 lần",test:n=>n===1},
      {id:"two_three",label:"Đặt 2–3 lần",test:n=>n>=2&&n<=3},
      {id:"four_five",label:"Đặt 4–5 lần",test:n=>n>=4&&n<=5},
      {id:"over_five",label:"Trên 5 lần",test:n=>n>5}
    ].map(b=>({...b,customers:customers.filter(c=>b.test(c.bookings.length))}));
    const countBy=(arr,fn)=>{const m=new Map();arr.forEach(x=>{const k=String(fn(x)||"Chưa cập nhật").trim()||"Chưa cập nhật";m.set(k,(m.get(k)||0)+1)});return [...m.entries()].sort((a,b)=>b[1]-a[1]);};
    const pickupStats=countBy(activeRows,x=>x.pickup).slice(0,12);
    const routeStats=countBy(activeRows,x=>`${x.pickup||"Chưa rõ điểm đón"} → ${x.dropoff||"Chưa rõ điểm trả"}`).slice(0,12);
    window.__customerReportData={rows,activeRows,customers,newCustomers,oldCustomers,returning,buckets,pickupStats,routeStats,drivers};
    const metric=(id,val,label,sub="")=>`<button type="button" class="cr-metric" onclick="showCustomerReportDetail('${id}')"><b>${val}</b><span>${label}</span>${sub?`<small>${sub}</small>`:""}</button>`;
    host.innerHTML=`<div class="customer-report-stats cr-overview">
      ${metric("all",total,"Tổng khách",`${activeRows.length} lượt đặt vé`)}
      ${metric("new",newCustomers.length,"Khách mới","Lần đầu xuất hiện trong kỳ")}
      ${metric("old",oldCustomers.length,"Khách cũ","Đã từng đặt trước kỳ")}
      ${metric("returning",returning.length,"Khách quay lại","Đặt từ 2 lần trong kỳ")}
      <div class="cr-metric cr-static"><b>${pax}</b><span>Tổng số khách đi</span></div>
      <div class="cr-metric cr-static"><b>${fare.toLocaleString("vi-VN")}đ</b><span>Tổng giá vé</span></div>
    </div>
    <h4 class="cr-section-title">📈 Phân nhóm theo số lần đặt vé trong kỳ</h4>
    <div class="customer-report-stats cr-frequency">${buckets.map(b=>metric(b.id,b.customers.length,b.label,"Nhấn để xem danh sách khách")).join("")}</div>
    <div class="cr-analytics-grid">
      <section class="cr-panel"><h4>📍 Điểm đón khách nhiều / ít</h4><p class="muted">Xếp theo số lượt khách đặt tại từng điểm đón.</p><div class="cr-ranking">${pickupStats.map(([name,n],i)=>`<button onclick="showCustomerReportDetail('pickup',${i})"><span>${i+1}. ${esc(name)}</span><b>${n} lượt</b></button>`).join("")||'<p class="muted">Chưa có dữ liệu.</p>'}</div></section>
      <section class="cr-panel"><h4>🛣️ Tuyến có nhiều lượt đặt</h4><p class="muted">Thống kê theo điểm đón và điểm trả.</p><div class="cr-ranking">${routeStats.map(([name,n],i)=>`<button onclick="showCustomerReportDetail('route',${i})"><span>${i+1}. ${esc(name)}</span><b>${n} lượt</b></button>`).join("")||'<p class="muted">Chưa có dữ liệu.</p>'}</div></section>
    </div>
    <div class="customer-report-stats cr-status-stats"><div><b>${done}</b><small>Đã đón / hoàn tất</small></div><div><b>${notDone}</b><small>Chưa hoàn tất</small></div><div><b>${cancel}</b><small>Đã hủy</small></div></div>
    <div id="customerReportDetail" class="cr-detail"><p class="muted">Chọn một chỉ số hoặc nhóm báo cáo để xem danh sách chi tiết.</p></div>
    <div class="muted cr-footnote">Khách được nhận diện theo số điện thoại đã chuẩn hóa. Đơn hủy không tính vào tần suất đặt vé. Khách mới/cũ được đối chiếu với lịch sử trước ngày bắt đầu kỳ.</div>`;
  }catch(e){host.innerHTML=`<p class="booking-history-error">Không tải được báo cáo: ${esc(e.message||e)}</p>`;}
}
function showCustomerReportDetail(type,index){
  const data=window.__customerReportData,host=$("customerReportDetail");if(!data||!host)return;
  let title="",rows=[];
  if(type==="all"){title="Danh sách tất cả khách";rows=data.customers.flatMap(c=>c.bookings);}
  else if(type==="new"){title="Danh sách khách mới";rows=data.newCustomers.flatMap(c=>c.bookings);}
  else if(type==="old"){title="Danh sách khách cũ";rows=data.oldCustomers.flatMap(c=>c.bookings);}
  else if(type==="returning"){title="Danh sách khách quay lại";rows=data.returning.flatMap(c=>c.bookings);}
  else if(["once","two_three","four_five","over_five"].includes(type)){const b=data.buckets.find(x=>x.id===type);title=`Danh sách khách ${b?.label||""}`;rows=(b?.customers||[]).flatMap(c=>c.bookings);}
  else if(type==="pickup"){const name=data.pickupStats[index]?.[0];title=`Danh sách khách tại điểm đón: ${name||""}`;rows=data.activeRows.filter(x=>(String(x.pickup||"Chưa cập nhật").trim()||"Chưa cập nhật")===name);}
  else if(type==="route"){const name=data.routeStats[index]?.[0];title=`Danh sách khách tuyến: ${name||""}`;rows=data.activeRows.filter(x=>`${x.pickup||"Chưa rõ điểm đón"} → ${x.dropoff||"Chưa rõ điểm trả"}`===name);}
  const uniq=new Map();rows.forEach(x=>uniq.set(x.id,x));rows=[...uniq.values()].sort((a,b)=>(String(b.trip_date)+String(b.pickup_time)).localeCompare(String(a.trip_date)+String(a.pickup_time)));
  host.innerHTML=`<div class="cr-detail-head"><h4>${esc(title)}</h4><b>${rows.length} lượt đặt</b></div><div class="table-wrap"><table class="customer-report-table"><thead><tr><th>Ngày / Giờ</th><th>Khách / SĐT</th><th>Điểm đón → trả</th><th>SL khách</th><th>Giá vé</th><th>Trạng thái</th><th>Tài xế</th></tr></thead><tbody>${rows.map(x=>{const d=(drivers||[]).find(y=>String(y.id)===String(x.driver_id));return `<tr><td>${esc(formatDateVN(x.trip_date))}<br>${esc(formatTime(x.pickup_time))}</td><td>${esc(x.name||"Khách")}<br>${esc(x.phone||"")}</td><td>${esc(x.pickup||"")} → ${esc(x.dropoff||"")}</td><td>${Number(x.passenger_count)||0}</td><td>${(Number(x.fare)||0).toLocaleString("vi-VN")}đ</td><td>${esc(statusNames[x.status]||x.status||"")}</td><td>${esc(d?driverDisplayName(d):"Chưa gán")}</td></tr>`}).join("")||'<tr><td colspan="7">Không có dữ liệu phù hợp.</td></tr>'}</tbody></table></div>`;
}

function fixedTripOrder(){try{const a=JSON.parse(localStorage.getItem("dispatcher-fixed-trip-order")||"[]");return Array.isArray(a)?a.map(String):[];}catch(e){return [];}}
function moveFixedTrip(id,direction){const rows=[...fixedTripTemplates].sort((a,b)=>String(a.time).localeCompare(String(b.time)));const saved=fixedTripOrder(),pos=new Map(saved.map((x,i)=>[x,i]));rows.sort((a,b)=>(pos.get(String(a.id))??1e9)-(pos.get(String(b.id))??1e9)||String(a.time).localeCompare(String(b.time)));const i=rows.findIndex(x=>String(x.id)===String(id)),j=i+(direction==="up"?-1:1);if(i<0||j<0||j>=rows.length)return;[rows[i],rows[j]]=[rows[j],rows[i]];localStorage.setItem("dispatcher-fixed-trip-order",JSON.stringify(rows.map(x=>String(x.id))));tripPlanList();}
function tripPlanList(){ensureFixedTripPlans();const today=todayISO();const saved=fixedTripOrder(),pos=new Map(saved.map((x,i)=>[x,i]));const rows=fixedTripTemplates.slice().sort((a,b)=>(pos.get(String(a.id))??1e9)-(pos.get(String(b.id))??1e9)||String(a.time).localeCompare(String(b.time)));$("content").innerHTML=`<div class="card fixed-trip-manager"><div class="waiting-list-head"><div><h3>🚌 Quản lý chuyến & tuyến cố định</h3><span class="muted">Có thể đổi thứ tự bằng nút ↑ ↓; thứ tự lưu trên thiết bị điều hành này.</span></div><button class="btn primary" onclick="tripPlanForm()">＋ Thêm chuyến</button></div><div class="fixed-trip-list">${rows.map((x,i)=>{const current=activePlanForDate(today)?.key===fixedTripForDate(today,x.id)?.key;return `<div class="fixed-trip-row ${current?'plan-current':''}"><div class="fixed-trip-time">🕐 <b>${esc(x.time)}</b><div class="trip-plan-order"><button class="btn ghost compact-btn" ${i===0?'disabled':''} onclick="moveFixedTrip('${esc(x.id)}','up')" title="Đưa chuyến lên">↑</button><button class="btn ghost compact-btn" ${i===rows.length-1?'disabled':''} onclick="moveFixedTrip('${esc(x.id)}','down')" title="Đưa chuyến xuống">↓</button></div></div><div class="fixed-trip-name"><b>${esc(x.name)}</b><span>📍 ${esc(x.pickup)} → 🏁 ${esc(x.dropoff)}</span></div><div class="fixed-trip-state">${current?'<span class="current-trip-badge">ĐANG ĐẾN GIỜ</span>':''}<div class="trip-plan-actions"><button class="btn ghost" onclick="tripPlanForm('${esc(x.id)}')">✏️ Sửa</button><button class="btn ghost danger" onclick="deleteTripPlan('${esc(x.id)}')">🗑️ Xóa</button></div></div></div>`}).join("")}</div></div>`}
function tripPlanForm(id=""){const f=fixedTripTemplates.find(x=>String(x.id)===String(id));$("content").innerHTML=`<div class="card"><div class="waiting-list-head"><div><h3>${f?'✏️ Sửa chuyến / tuyến cố định':'＋ Thêm chuyến / tuyến cố định'}</h3><span class="muted">Giờ và tuyến sẽ tự động dùng khi điều hành thêm khách.</span></div><button class="btn ghost" onclick="tripPlanList()">← Quay lại</button></div><form onsubmit="saveTripPlan(event,'${esc(id)}')"><div class="field"><label>🕐 Giờ chuyến</label><input id="pt" type="time" value="${esc(f?.time||'')}" required></div><div class="field"><label>🚌 Tên chuyến</label><input id="pn" value="${esc(f?.name||'')}" placeholder="Ví dụ: Chuyến 03h00" required></div><div class="field"><label>📍 Điểm đón / Tuyến đi</label><input id="pp" value="${esc(f?.pickup||'')}" placeholder="Thanh Hóa" required></div><div class="field"><label>🏁 Điểm trả / Tuyến đến</label><input id="pd" value="${esc(f?.dropoff||'')}" placeholder="Hà Nội" required></div><div class="actions"><button type="button" class="btn ghost" onclick="tripPlanList()">Hủy</button><button class="btn primary">✓ ${f?'Lưu thay đổi':'Tạo chuyến'}</button></div></form></div>`}
async function saveTripPlan(e,id=""){
  e?.preventDefault();
  const time=$("pt")?.value,name=$("pn")?.value.trim(),pickup=$("pp")?.value.trim(),dropoff=$("pd")?.value.trim();
  if(!time||!name||!pickup||!dropoff)return alert("Vui lòng nhập đầy đủ thông tin chuyến.");
  let old=null;
  if(id){
    const f=fixedTripTemplates.find(x=>String(x.id)===String(id));
    if(!f)return alert("Không tìm thấy chuyến.");
    old={...f};
    Object.assign(f,{time,name,pickup,dropoff});
  }else{
    fixedTripTemplates.push({id:"custom_"+Date.now(),time,name,pickup,dropoff});
  }
  saveFixedTripTemplates();

  // Đồng bộ quan hệ chuyến → khách: khách mới dùng khóa ổn định theo ID chuyến.
  // Với dữ liệu cũ, thử chuyển cả khóa cũ (ngày+giờ+tuyến) sang khóa mới.
  if(old){
    const dates=new Set(trips.map(t=>t.trip_date).filter(Boolean));
    for(const date of dates){
      const newKey=tripPlanKey({date,id:old.id});
      const oldStable=tripPlanKey({date,id:old.id});
      const oldLegacy=legacyTripPlanKey({date,time:old.time,pickup:old.pickup,dropoff:old.dropoff});
      try{
        let q=sb.from("trips").update({pickup_time:time,trip_plan_key:newKey}).eq("trip_plan_key",oldLegacy);
        await q;
      }catch(err){console.warn("Không thể đồng bộ khóa chuyến cũ:",err)}
      // Nếu dữ liệu đã dùng khóa ổn định thì chỉ cần cập nhật giờ.
      try{await sb.from("trips").update({pickup_time:time,trip_plan_key:newKey}).eq("trip_plan_key",oldStable)}catch(err){console.warn("Không thể đồng bộ chuyến:",err)}
      // Dữ liệu V7.2.x có thể chưa có trip_plan_key: chỉ tự đồng bộ khi
      // đây là chuyến duy nhất có giờ cũ, tránh sửa nhầm chuyến khác.
      const sameTime=fixedTripTemplates.filter(x=>String(x.time).slice(0,5)===String(old.time).slice(0,5));
      if(sameTime.length===0){
        try{await sb.from("trips").update({pickup_time:time}).eq("trip_date",date).eq("pickup_time",old.time)}catch(err){console.warn("Không thể đồng bộ khách cũ:",err)}
      }
    }
  }
  tripPlans=[];
  ensureFixedTripPlans();
  await refresh();
  tripPlanList();
}

function deleteTripPlan(id){const f=fixedTripTemplates.find(x=>String(x.id)===String(id));if(!f)return;if(!confirm(`Xóa chuyến ${f.time} · ${f.pickup} → ${f.dropoff}?\n\nKhách đã đặt trước vẫn giữ nguyên thông tin chuyến.`))return;fixedTripTemplates=fixedTripTemplates.filter(x=>String(x.id)!==String(id));saveFixedTripTemplates();tripPlanList();}

function assign(id){
  const t=trips.find(x=>x.id===id);
  if(!t)return;

  const currentDriver=t.driver_id||"";
  const currentDriverCount={};
  drivers.forEach(d=>currentDriverCount[d.id]=trips.filter(x=>x.driver_id===d.id && !["done","cancel"].includes(x.status)).length);

  $("content").innerHTML=`
    <div class="assign-overlay">
      <div class="assign-modal">
        <div class="assign-head">
          <div>
            <h3>${t.driver_id?"Đổi tài xế":"Phân công tài xế"}</h3>
            <div class="muted">${esc(t.name)} · ${+t.passenger_count||0} khách · ${esc(String(t.pickup_time||"").slice(0,5))}</div>
          </div>
          <button class="modal-close" onclick="dashboard()">×</button>
        </div>

        <div class="assign-route">
          <div>📍 <b>Đón:</b> ${esc(t.pickup)}</div>
          <div>🏁 <b>Trả:</b> ${esc(t.dropoff)}</div>
        </div>

        <div class="field">
          <label>🚐 Chọn tài xế</label>
          <select id="sel" class="driver-select">
            <option value="">-- Chưa phân công --</option>
            ${drivers.map(d=>`
              <option value="${d.id}" ${d.id===currentDriver?"selected":""}>
                ${esc(d.name)}${d.phone?" · "+esc(d.phone):""} · đang có ${currentDriverCount[d.id]||0} khách
              </option>`).join("")}
          </select>
        </div>

        <div class="assign-info">
          <span>👥 ${+t.passenger_count||0} khách</span>
          <span>📅 ${esc(formatDateVN(t.trip_date)||"")}</span>
          <span>🕐 ${esc(String(t.pickup_time||"").slice(0,5))}</span>
        </div>

        <div class="actions assign-actions">
          <button class="btn ghost" onclick="dashboard()">Hủy</button>
          <button class="btn primary" onclick="saveAssign(${t.id})">✓ Xác nhận</button>
        </div>
      </div>
    </div>`;
}

async function saveAssign(id){
  const driverId=$("sel")?.value||null;
  const t=trips.find(x=>x.id===id);
  if(!t)return;

  if(t.driver_id===driverId){
    dashboard();
    return;
  }

  const nextStatus=driverId?"assigned":"wait";
  const {error}=await sb.from("trips")
    .update({driver_id:driverId,status:nextStatus})
    .eq("id",id);

  if(error){
    alert(error.message);
    return;
  }

  // Ghi lịch sử thao tác của điều hành để tài xế nhận Realtime + âm thanh.
  await sb.from("status_history").insert({trip_id:id,status:nextStatus,user_id:me.id});
  if(driverId)await sendPushToDriver(driverId,`Điều hành vừa ${nextStatus==="assigned"?"phân công":"bỏ phân công"} khách ${t.name||"Khách"} · ${formatTime(t.pickup_time)}.`,id);
  await refresh();
  dashboard();
}

async function receiveTripGroup(date,time){
  if(me?.role!=="driver")return;
  const hhmm=String(time||"").slice(0,5);
  const ids=trips.filter(t=>t.trip_date===date && String(t.pickup_time||"").slice(0,5)===hhmm && t.driver_id===me.id && t.status==="assigned").map(t=>t.id);
  if(!ids.length)return;
  if(!confirm(`Tiếp nhận toàn bộ chuyến ${hhmm} ngày ${formatDateVN(date)} (${ids.length} khách đặt)?`))return;
  const {error}=await sb.from("trips").update({status:"received"}).in("id",ids);
  if(error){alert(error.message);return;}
  try{await sb.from("status_history").insert(ids.map(id=>({trip_id:id,status:"received",user_id:me.id})));for(const id of ids){const t=trips.find(x=>String(x.id)===String(id));if(t)await sendPushToRole("dispatcher",`Tài xế ${me.name||""} đã nhận khách ${t.name||"Khách"}.`,id,me.id);}}catch(err){console.warn("Không ghi được lịch sử trạng thái:",err);}
  await refresh();
  dashboard();
}

async function status(id,s){
  let {data:t}=await sb.from("trips").select("status,driver_id,pickup").eq("id",id).single();
  if(!t||t.driver_id!==me.id)return alert("Bạn không có quyền với khách này");
  if(s==="done"&&t.status!=="picked")return alert("Khách chưa được xác nhận đã đón.");
  let {error}=await sb.from("trips").update({status:s}).eq("id",id);
  if(error)alert(error.message);else{await sb.from("status_history").insert({trip_id:id,status:s,user_id:me.id});const labels={received:"đã nhận khách",arrived:"đã đến điểm đón",picked:"đã đón khách",done:"đã trả khách"};const notice=s==="picked"?`Tài xế ${me.name||""} đã đón khách ${t.pickup||"tại điểm đón"}.`:`Tài xế ${me.name||""} ${labels[s]||"cập nhật trạng thái"} Khách.`;await sendPushToRole("dispatcher",notice,id,me.id);await refresh();dashboard()}
}
function driverCancelChangeTrip(id){
  if(me?.role!=="driver")return;
  const t=trips.find(x=>String(x.id)===String(id));
  if(!t||String(t.driver_id)!==String(me.id))return alert("Bạn không có quyền với khách này.");
  const options=(Array.isArray(fixedTripTemplates)?fixedTripTemplates:[])
    .filter(x=>String(x.time||"").slice(0,5)!==String(t.pickup_time||"").slice(0,5))
    .map(x=>`<option value="${esc(String(x.time||"").slice(0,5))}">${esc(String(x.time||"").slice(0,5))}${x.name?" · "+esc(x.name):""}</option>`).join("");
  document.body.insertAdjacentHTML("beforeend",`<div class="assign-overlay" id="driverCancelChangeOverlay">
    <div class="assign-modal failure-modal">
      <div class="assign-head"><div><h3>↪ Khách hủy / đổi chuyến</h3><div class="muted">${esc(t.name||"Khách")} · ${esc(formatTime(t.pickup_time))}</div></div><button class="modal-close" onclick="closeDriverCancelChange()">×</button></div>
      <div class="failure-reasons">
        <button type="button" class="failure-reason-btn" onclick="driverConfirmCancel(${Number(t.id)},'Khách hủy')">✕ Khách hủy chuyến</button>
        <button type="button" class="failure-reason-btn" onclick="document.getElementById('driverChangeTimeBox').style.display='block'">↪ Khách đổi chuyến</button>
      </div>
      <div id="driverChangeTimeBox" style="display:none;margin-top:12px">
        <label for="driverChangeTime">Chọn giờ chạy khác</label>
        <select id="driverChangeTime" class="field-input">${options||'<option value="">Không có giờ chạy khác</option>'}</select>
        <button type="button" class="btn primary" style="margin-top:8px" onclick="driverConfirmChange(${Number(t.id)})">✓ Xác nhận đổi chuyến</button>
      </div>
    </div></div>`);
}
function closeDriverCancelChange(){document.getElementById("driverCancelChangeOverlay")?.remove();}
async function driverConfirmCancel(id,reason){
  if(me?.role!=="driver")return;
  const t=trips.find(x=>String(x.id)===String(id));
  if(!t||String(t.driver_id)!==String(me.id))return alert("Bạn không có quyền với khách này.");
  const {error:logError}=await sb.from("trip_failures").insert({trip_id:id,driver_id:me.id,reason,detail:reason,created_at:new Date().toISOString()});
  if(logError)return alert("Không lưu được lý do hủy: "+logError.message);
  const {error}=await sb.from("trips").update({status:"cancel"}).eq("id",id).eq("driver_id",me.id);
  if(error)return alert("Không cập nhật được trạng thái: "+error.message);
  await sb.from("status_history").insert({trip_id:id,status:"cancel",user_id:me.id});
  closeDriverCancelChange();alert("Đã ghi nhận khách hủy chuyến.");await loadTrips();
}
async function driverConfirmChange(id){
  if(me?.role!=="driver")return;
  const t=trips.find(x=>String(x.id)===String(id));
  const time=document.getElementById("driverChangeTime")?.value;
  if(!t||String(t.driver_id)!==String(me.id))return alert("Bạn không có quyền với khách này.");
  if(!time)return alert("Vui lòng chọn giờ chạy khác.");
  const {error}=await sb.from("trips").update({pickup_time:time,status:"assigned"}).eq("id",id).eq("driver_id",me.id);
  if(error)return alert("Không đổi được chuyến: "+error.message);
  await sb.from("status_history").insert({trip_id:id,status:"assigned",user_id:me.id});
  closeDriverCancelChange();alert("Đã cập nhật giờ chạy. Điều hành sẽ thấy thay đổi sau khi đồng bộ.");await loadTrips();
}
function reportPickupFailure(id){
  if(me?.role!=="driver")return;
  const t=trips.find(x=>String(x.id)===String(id));
  if(!t||String(t.driver_id)!==String(me.id))return alert("Bạn không có quyền với khách này.");
  document.body.insertAdjacentHTML("beforeend",`<div class="assign-overlay" id="failureOverlay"><div class="assign-modal failure-modal">
    <div class="assign-head"><div><h3>❌ Không đón được khách</h3><div class="muted">${esc(t.name||"Khách")} · ${esc(formatTime(t.pickup_time))}</div></div><button class="modal-close" onclick="closeFailureModal()">×</button></div>
    <div class="failure-reasons">
      <button type="button" class="failure-reason-btn" onclick="submitPickupFailure(${t.id},'Khách không nghe máy')">📞 Khách không nghe máy</button>
      <button type="button" class="failure-reason-btn" onclick="submitPickupFailure(${t.id},'Khách không có mặt')">👤 Khách không có mặt</button>
      <button type="button" class="failure-reason-btn" onclick="submitPickupFailure(${t.id},'Sai/không tìm thấy điểm đón')">📍 Sai/không tìm thấy điểm đón</button>
      <button type="button" class="failure-reason-btn" onclick="submitPickupFailure(${t.id},'Khách hủy tại điểm đón')">🚫 Khách hủy tại điểm đón</button>
      <button type="button" class="failure-reason-btn" onclick="submitPickupFailure(${t.id},'Sự cố xe/tài xế')">🚐 Sự cố xe/tài xế</button>
      <button type="button" class="failure-reason-btn other" onclick="showFailureOther()">📝 Lý do khác</button>
    </div>
    <div id="failureOtherBox" style="display:none;margin-top:12px"><input id="failureOtherText" class="field-input" placeholder="Nhập lý do cụ thể..."><button type="button" class="btn primary" style="margin-top:8px" onclick="submitPickupFailureOther(${t.id})">✓ Xác nhận</button></div>
  </div></div>`);
}
function closeFailureModal(){document.getElementById("failureOverlay")?.remove();}
function showFailureOther(){const box=$("failureOtherBox");if(box)box.style.display="block";setTimeout(()=>$("failureOtherText")?.focus(),50);}
async function submitPickupFailure(id,reason){await savePickupFailure(id,reason,"");}
async function submitPickupFailureOther(id){const reason=$("failureOtherText")?.value.trim();if(!reason)return alert("Vui lòng nhập lý do.");await savePickupFailure(id,reason,reason);}
async function savePickupFailure(id,reason,detail){
  if(me?.role!=="driver")return;
  const t=trips.find(x=>String(x.id)===String(id));
  if(!t||String(t.driver_id)!==String(me.id))return alert("Bạn không có quyền với khách này.");
  const {error}=await sb.from("trip_failures").insert({trip_id:id,driver_id:me.id,reason,detail,created_at:new Date().toISOString()});
  if(error)return alert(error.message);
  const u=await sb.from("trips").update({status:"failed_pickup"}).eq("id",id).eq("driver_id",me.id);
  if(u.error)return alert(u.error.message);
  const h=await sb.from("status_history").insert({trip_id:id,status:"failed_pickup",user_id:me.id});
  if(h.error)console.warn("Không ghi được lịch sử trạng thái:",h.error);
  await sendPushToRole("dispatcher",`Tài xế ${me.name||""} báo KHÔNG ĐÓN được khách ${t.name||"Khách"}: ${reason}.`,id,me.id);
  closeFailureModal();await refresh();dashboard();
}

async function cancelTrip(id){
  if(me?.role!=="driver")return;
  const t=trips.find(x=>String(x.id)===String(id));
  if(!t||String(t.driver_id)!==String(me.id))return alert("Bạn không có quyền với khách này.");
  if(!["assigned","received","arrived"].includes(t.status))return alert("Chỉ có thể hủy khách trước khi xác nhận đã đón.");
  if(!confirm(`Xác nhận hủy khách ${t.name||"này"}?`))return;
  const {error}=await sb.from("trips").update({status:"cancel"}).eq("id",id).eq("driver_id",me.id);
  if(error)return alert(error.message);
  const h=await sb.from("status_history").insert({trip_id:id,status:"cancel",user_id:me.id});
  if(h.error)console.warn("Không ghi được lịch sử hủy:",h.error);
  await sendPushToRole("dispatcher",`Tài xế ${me.name||""} đã hủy khách ${t.name||"Khách"}.`,id,me.id);
  await refresh();dashboard();
}
function driverList(){staffList("driver")}
function staffEditForm(u){$("content").innerHTML=`<div class="card"><div class="waiting-list-head"><div><h3>✏️ Sửa nhân viên</h3><span class="muted">Cập nhật thông tin và quyền hoạt động.</span></div><button class="btn ghost" onclick="staffList()">← Quay lại</button></div><form onsubmit="saveStaffEdit(event,'${esc(u.id)}')"><div class="field"><label>Họ và tên</label><input id="sn" value="${esc(u.name||"")}" required></div><div class="field"><label>Số điện thoại</label><input id="sp" value="${esc(u.phone||"")}"></div><div class="field"><label>Vai trò</label><select id="sr"><option value="driver" ${u.role==='driver'?"selected":""}>Lái xe</option><option value="dispatcher" ${u.role==='dispatcher'?"selected":""}>Điều hành</option></select></div><div class="actions"><button type="button" class="btn ghost" onclick="staffList()">Hủy</button><button class="btn primary">✓ Lưu thay đổi</button></div></form></div>`}
async function saveStaffEdit(e,id){e.preventDefault();try{await manage({action:"update",id,name:$("sn").value.trim(),phone:$("sp").value.trim(),role:$("sr").value});alert("Đã cập nhật");staffList()}catch(e){alert(e.message)}}
async function deleteStaff(id,name){if(id===me.id)return alert("Không thể xóa tài khoản đang đăng nhập.");if(!confirm(`Xóa nhân viên ${name||"này"}?\n\nNếu hệ thống quản lý người dùng không hỗ trợ xóa Auth, tài khoản sẽ được khóa thay thế.`))return;try{await manage({action:"delete",id});alert("Đã xóa nhân viên");staffList()}catch(e){try{await manage({action:"update",id,active:false});alert("Không thể xóa Auth trực tiếp, đã khóa tài khoản thay thế.");staffList()}catch(x){alert(e.message)}}}
function enableAudio(){try{audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();audioCtx.resume();renderRealtimeNotice("Âm thanh thông báo đã sẵn sàng.");}catch(e){alert("Trình duyệt không hỗ trợ âm thanh.")}}
function notifySound(text=""){try{audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();audioCtx.resume();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.frequency.value=880;g.gain.value=.08;o.connect(g);g.connect(audioCtx.destination);o.start();setTimeout(()=>o.frequency.value=1175,120);setTimeout(()=>o.stop(),300)}catch(e){} if(text&&'Notification' in window&&Notification.permission==='granted'){try{new Notification('Trung Chuyển Nhà Xe',{body:text,tag:'trung-chuyen'});}catch(e){}}}
async function requestDriverNotifications(){try{if('Notification' in window&&Notification.permission==='default')await Notification.requestPermission()}catch(e){}}

function updateTripTimeStates(){
  // V7.6.2: chỉ cập nhật trạng thái khóa của nhóm chuyến; tuyệt đối không ghi textContent
  // lên thẻ khách vì thao tác đó sẽ xóa toàn bộ tên, điểm đón và nút thao tác.
  const now=nowVNParts();
  const nowKey=`${now.year}-${now.month}-${now.day} ${now.hour}:${now.minute}`;
  document.querySelectorAll(".trip-group-list[data-reveal-time]").forEach(el=>{
    const revealAt=String(el.getAttribute("data-reveal-time")||"");
    if(!revealAt)return;
    el.classList.toggle("trip-privacy-locked",nowKey<revealAt);
  });
  // Tô sáng chuyến sắp chạy trong vòng 120 phút; cập nhật theo đồng hồ Việt Nam mỗi lần tick.
  // Không phụ thuộc activePlan vì dữ liệu khách có thể không khớp khóa mẫu chuyến.
  const todayKey=`${now.year}-${now.month}-${now.day}`;
  const nowTotal=Number(now.hour)*60+Number(now.minute);
  document.querySelectorAll(".trip-day-group[data-trip-date][data-trip-time]").forEach(group=>{
    const date=String(group.getAttribute("data-trip-date")||"");
    const tm=String(group.getAttribute("data-trip-time")||"").slice(0,5).match(/^(\d{1,2}):(\d{2})$/);
    if(!tm||date!==todayKey)return;
    const target=Number(tm[1])*60+Number(tm[2]);
    const delta=target-nowTotal;
    group.classList.toggle("trip-upcoming-soon",delta>=0&&delta<=120);
  });
  // Đồng hồ đếm ngược chỉ cập nhật các nhãn chuyên dụng, không cập nhật thẻ khách.
  document.querySelectorAll(".trip-countdown[data-trip-date][data-trip-time]").forEach(el=>{
    const date=el.getAttribute("data-trip-date")||"";
    const time=String(el.getAttribute("data-trip-time")||"").slice(0,5);
    if(!date||!time)return;
    const target=new Date(`${date}T${time}:00`);
    if(Number.isNaN(target.getTime()))return;
    const diff=target.getTime()-Date.now();
    const mins=Math.round(Math.abs(diff)/60000);
    el.textContent=diff>0?(mins<60?`Còn ${mins} phút`:`Còn ${Math.floor(mins/60)} giờ ${mins%60} phút`):(mins===0?"Đến giờ":(mins<60?`Đã qua ${mins} phút`:`Đã qua ${Math.floor(mins/60)} giờ ${mins%60} phút`));
    el.classList.toggle("trip-time-past",diff<0);
    el.classList.toggle("trip-time-now",Math.abs(diff)<=60000);
  });
}
function startRealtimeClock(){if(notificationTimer)clearInterval(notificationTimer);if(me?.role==="driver")requestDriverNotifications();notificationTimer=setInterval(()=>{updateTripTimeStates();const el=document.getElementById("realtimeIndicator");if(el){const age=Math.round((Date.now()-lastRealtimeAt)/1000);el.textContent=age<=8?"🟢 Đang đồng bộ":"🟠 Đang kiểm tra lại"}},15000);updateTripTimeStates()}
const alertedKeys=new Set();
function checkTripAlerts(){}
async function historyList(){let r=await sb.from('status_history').select('*').order('created_at',{ascending:false}).limit(500);if(r.error)return alert(r.error.message);const hs=r.data||[],ids=[...new Set(hs.map(x=>x.trip_id).filter(Boolean))];let ts=[];if(ids.length){const q=await sb.from('trips').select('id,name,phone,pickup,dropoff,pickup_time,trip_date,driver_id').in('id',ids);ts=q.data||[]}const dm={};const dids=[...new Set(ts.map(t=>t.driver_id).filter(Boolean))];if(dids.length){const q=await sb.from('profiles').select('id,name,phone').in('id',dids);(q.data||[]).forEach(d=>dm[d.id]=d)}const tm={};ts.forEach(t=>tm[t.id]=t);let rows=hs.map(h=>{const t=tm[h.trip_id]||{},d=dm[t.driver_id];return {...h,t,d}}).filter(x=>!historyDriverFilter||x.d?.id===historyDriverFilter);$('content').innerHTML=`<div class="card"><div class="waiting-list-head"><div><h3>🕘 Lịch sử đón / trả khách</h3><span class="muted">Theo dõi thời gian và tài xế thực hiện.</span></div><select class="driver-select" onchange="historyDriverFilter=this.value;historyList()"><option value="">Tất cả tài xế</option>${drivers.map(d=>`<option value="${esc(d.id)}" ${String(historyDriverFilter)===String(d.id)?'selected':''}>${esc(d.name)}</option>`).join('')}</select></div>${rows.map(x=>`<div class="history-row"><b>${esc(x.t?.name||'Khách')}</b><span>${esc(statusNames[x.status]||x.status)}</span><span>🚐 ${esc(x.d?.name||'Chưa rõ')}</span><span>📅 ${esc(formatDateVN(x.t?.trip_date))} · ${esc(formatTime(x.t?.pickup_time))}</span><small>${x.created_at?new Date(x.created_at).toLocaleString('vi-VN'):''}</small></div>`).join('')||'<p class="muted">Chưa có lịch sử.</p>'}</div>`}
let driverMapInstance=null,driverMarkers={},driverMapTimer=null;
function driverPresence(p){const age=(Date.now()-new Date(p.updated_at).getTime())/60000;if(age<=2)return ['🟢','Đang online'];if(age<=5)return ['🟠','Chậm cập nhật'];return ['🔴','Mất tín hiệu']}
function currentDriverTrips(driverId){const today=todayISO();return (trips||[]).filter(t=>t.driver_id===driverId&&t.trip_date===today&&!['done','cancel'].includes(t.status))}
async function loadDriverLocations(){const r=await sb.from('driver_locations').select('driver_id,latitude,longitude,updated_at');if(!r.error)driverLocations=r.data||[]}
let gpsLastSentAt=null,gpsErrorMsg='',gpsLastSentPoint=null;
function gpsDistanceMeters(a,b){if(!a||!b)return Infinity;const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r;const x=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));}
function gpsStatusText(){return gpsLastSentAt?`📍 GPS đang hoạt động · ${new Date(gpsLastSentAt).toLocaleTimeString('vi-VN')}`:(gpsErrorMsg?`⚠️ ${esc(gpsErrorMsg)}`:'📍 Chưa bật GPS');}
async function sendDriverLocation(pos){
  if(!me?.id||!sb)return;
  const point={lat:Number(pos.coords.latitude),lng:Number(pos.coords.longitude)};
  const elapsed=gpsLastSentAt?Date.now()-gpsLastSentAt:Infinity;
  const moved=gpsDistanceMeters(gpsLastSentPoint,point)>=35;
  if(gpsLastSentAt&&elapsed<15000)return;
  if(gpsLastSentAt&&!moved&&elapsed<60000)return;
  const payload={driver_id:me.id,latitude:point.lat,longitude:point.lng,updated_at:new Date().toISOString()};
  const r=await sb.from('driver_locations').upsert(payload,{onConflict:'driver_id'});
  if(r.error){gpsErrorMsg=r.error.message;console.error('GPS Supabase:',r.error);renderGpsNotice();return;}
  gpsLastSentAt=Date.now();gpsLastSentPoint=point;gpsErrorMsg='';renderGpsNotice();
}
function renderGpsNotice(){const el=document.getElementById('gpsStatus');if(el)el.textContent=gpsStatusText();}
function startDriverLocation(){
  if(!navigator.geolocation){gpsErrorMsg='Thiết bị/trình duyệt không hỗ trợ GPS.';renderGpsNotice();return;}
  if(locationWatchId)navigator.geolocation.clearWatch(locationWatchId);
  gpsErrorMsg='Đang xin quyền vị trí…';renderGpsNotice();
  locationWatchId=navigator.geolocation.watchPosition(sendDriverLocation,err=>{
    const map={1:'Bạn chưa cho phép truy cập vị trí.',2:'Không xác định được vị trí.',3:'GPS phản hồi quá lâu.'};
    gpsErrorMsg=map[err.code]||err.message||'Không lấy được vị trí.';renderGpsNotice();
  },{enableHighAccuracy:false,maximumAge:15000,timeout:20000});
}
function requestDriverLocation(){startDriverLocation();}

async function driverMap(){
  if(!VIETMAP_API_KEY)return alert('Chưa cấu hình VIETMAP API Key. Hãy thêm VIETMAP_API_KEY vào HTML hoặc localStorage.');
  $('content').innerHTML=`<div class="card"><div class="waiting-list-head"><div><h3>🗺️ Bản đồ tài xế realtime · VIETMAP</h3><span class="muted">Vị trí tài xế được cập nhật tự động.</span></div><button class="btn ghost" onclick="driverMap()">↻ Làm mới</button></div><div id="driverMap" style="height:520px;border-radius:14px;overflow:hidden"></div><div id="driverMapList" class="driver-map-list"></div></div>`;
  try{
    await loadVietMapGL();
    renderDriverMap();
  }catch(e){
    console.warn('VIETMAP GL fallback:',e);
    try{await renderDriverMapLeaflet();}catch(e2){alert((e2&&e2.message)||'Không tải được bản đồ VIETMAP.');}
  }
}
function renderDriverMap(){
  if(!window.vietmapgl||!VIETMAP_API_KEY)return;
  if(vietmapLeafletMap)try{vietmapLeafletMap.remove()}catch(e){}
  if(vietmapMapInstance)try{vietmapMapInstance.remove()}catch(e){}
  vietmapMapInstance=new vietmapgl.Map({container:'driverMap',style:`${VIETMAP_STYLE_URL}?apikey=${encodeURIComponent(VIETMAP_API_KEY)}`,center:[105.8542,21.0285],zoom:9});
  vietmapMapInstance.addControl(new vietmapgl.NavigationControl());
  vietmapMapInstance.on('load',()=>updateVietMapDriverMarkers(true));
}
function updateVietMapDriverMarkers(fit){
  if(!vietmapMapInstance||!window.vietmapgl)return;
  const rows=drivers.map(d=>{const p=driverLocations.find(x=>x.driver_id===d.id);return {d,p,trips:currentDriverTrips(d.id)}}).filter(x=>x.p&&Number.isFinite(+x.p.latitude)&&Number.isFinite(+x.p.longitude));
  const bounds=[];
  rows.forEach(x=>{const id=x.d.id,lat=+x.p.latitude,lng=+x.p.longitude;bounds.push([lng,lat]);const [icon,state]=driverPresence(x.p);if(!vietmapDriverMarkers[id]){const el=document.createElement('div');el.style.cssText='width:22px;height:22px;border-radius:50%;background:#1976d2;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.35)';vietmapDriverMarkers[id]=new vietmapgl.Marker(el).setLngLat([lng,lat]).addTo(vietmapMapInstance);}else vietmapDriverMarkers[id].setLngLat([lng,lat]);vietmapDriverMarkers[id].setPopup(new vietmapgl.Popup({offset:24}).setHTML(`<b>${esc(driverDisplayName(x.d))}</b> ${icon}<br>🚐 ${state}<br>🚌 ${x.trips.length?x.trips.map(t=>esc(formatTime(t.pickup_time)+' · '+(t.pickup||''))).join('<br>'):'Không có chuyến đang chạy'}<br>👥 ${x.trips.reduce((n,t)=>n+(+t.passenger_count||0),0)} khách`));});
  Object.keys(vietmapDriverMarkers).forEach(id=>{if(!rows.some(x=>String(x.d.id)===String(id))){vietmapDriverMarkers[id].remove();delete vietmapDriverMarkers[id]}});
  const list=$('driverMapList');if(list)list.innerHTML=rows.map(x=>{const [icon,state]=driverPresence(x.p),count=x.trips.reduce((n,t)=>n+(+t.passenger_count||0),0);return `<div class="driver-map-row"><b>${icon} ${esc(driverDisplayName(x.d))}</b><span>${state}</span><span>🚌 ${x.trips.length?x.trips.map(t=>formatTime(t.pickup_time)).join(', '):'Không có chuyến'}</span><span>👥 ${count}</span></div>`}).join('')||'<p class="muted">Chưa có tài xế gửi vị trí.</p>';
  if(fit&&bounds.length===1)vietmapMapInstance.setCenter(bounds[0]);
  if(fit&&bounds.length>1){const b=new vietmapgl.LngLatBounds(bounds[0],bounds[0]);bounds.slice(1).forEach(x=>b.extend(x));vietmapMapInstance.fitBounds(b,{padding:30});}
}
function decodePolyline5(str){
  if(typeof str!=="string"||!str)return [];
  let index=0,lat=0,lng=0,out=[];
  try{
    while(index<str.length){
      let shift=0,result=0,b;
      do{b=str.charCodeAt(index++)-63;result|=(b&31)<<shift;shift+=5;}while(b>=32&&index<str.length);
      lat += (result&1)?~(result>>1):(result>>1);
      shift=0;result=0;
      do{b=str.charCodeAt(index++)-63;result|=(b&31)<<shift;shift+=5;}while(b>=32&&index<str.length);
      lng += (result&1)?~(result>>1):(result>>1);
      out.push([lat/1e5,lng/1e5]); // [lat,lng]
    }
  }catch(e){ return []; }
  return out;
}
function validLatLng(lat,lng){
  return Number.isFinite(lat)&&Number.isFinite(lng)&&
    Math.abs(lat)<=90&&Math.abs(lng)<=180&&
    !(Math.abs(lat)<0.000001&&Math.abs(lng)<0.000001);
}
function normalizeRoutePoints(raw, encoded){
  if(typeof raw==="string"){
    return encoded===false ? [] : decodePolyline5(raw);
  }
  if(!Array.isArray(raw))return [];
  const out=[];
  for(const p of raw){
    if(!Array.isArray(p)||p.length<2)continue;
    const a=Number(p[0]),b=Number(p[1]);
    if(!Number.isFinite(a)||!Number.isFinite(b))continue;
    // VIETMAP Route docs can expose raw points in lat,lng form when decoded.
    // If the first value looks like longitude and second like latitude, swap.
    let lat=a,lng=b;
    if(Math.abs(a)>90 && Math.abs(b)<=90){ lat=b; lng=a; }
    if(validLatLng(lat,lng))out.push([lat,lng]);
  }
  return out;
}
async function routeWithVietMap(originLat,originLng,destLat,destLng){
  if(!VIETMAP_API_KEY)throw Error('Chưa cấu hình VIETMAP API Key.');
  if(!validLatLng(Number(originLat),Number(originLng))||!validLatLng(Number(destLat),Number(destLng))){
    throw Error('Tọa độ điểm đi/điểm đón không hợp lệ.');
  }

  const u=new URL(VIETMAP_ROUTE_URL);
  u.searchParams.set('apikey',VIETMAP_API_KEY);
  u.searchParams.append('point',`${Number(originLat)},${Number(originLng)}`);
  u.searchParams.append('point',`${Number(destLat)},${Number(destLng)}`);
  // Route v4: lấy polyline chuẩn rồi tự giải mã, tránh lỗi geometry [0,0].
  u.searchParams.set('points_encoded','true');
  u.searchParams.set('vehicle','car');

  const r=await fetch(u.toString(),{headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('VIETMAP Route v4 HTTP '+r.status);
  const j=await r.json();
  if(j.code&&j.code!=='OK')throw Error(j.messages||j.code||'VIETMAP không tìm được tuyến');

  const path=j.paths?.[0]||null;
  if(!path)throw Error('VIETMAP Route v4 không trả về tuyến đường.');

  let points=[];
  if(typeof path.points==="string"){
    points=decodePolyline5(path.points);
  }else{
    points=normalizeRoutePoints(path.points,path.points_encoded);
  }

  // Một số phản hồi có geometry.coordinates; hỗ trợ thêm nhưng luôn chuẩn hóa về [lat,lng].
  if(points.length<2){
    const raw=path.geometry?.coordinates||path.route?.geometry?.coordinates||path.path;
    points=normalizeRoutePoints(raw,false);
  }

  // Nếu API trả geometry lỗi/điểm 0,0 thì không đưa dữ liệu đó vào MapLibre/VietMap GL.
  points=points.filter(p=>validLatLng(p[0],p[1]));

  if(points.length<2){
    throw Error('VIETMAP trả về hình học tuyến đường không hợp lệ. Vui lòng thử lại.');
  }

  return {...path,points};
}
let activeNavigation = null;

function navHaversine(lat1,lng1,lat2,lng2){
  const R=6371000, p=Math.PI/180;
  const a=Math.sin((lat2-lat1)*p/2)**2+
    Math.cos(lat1*p)*Math.cos(lat2*p)*Math.sin((lng2-lng1)*p/2)**2;
  return 2*R*Math.asin(Math.sqrt(a));
}
function navBearing(lat1,lng1,lat2,lng2){
  const p=Math.PI/180, y=Math.sin((lng2-lng1)*p)*Math.cos(lat2*p);
  const x=Math.cos(lat1*p)*Math.sin(lat2*p)-Math.sin(lat1*p)*Math.cos(lat2*p)*Math.cos((lng2-lng1)*p);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
}
function navNearestPoint(points,lat,lng){
  let best={index:0,distance:Infinity};
  for(let i=0;i<points.length;i++){
    const d=navHaversine(lat,lng,Number(points[i][0]),Number(points[i][1]));
    if(d<best.distance)best={index:i,distance:d};
  }
  return best;
}
function navRemainingDistance(points,index,lat,lng){
  if(!points?.length)return 0;
  let total=navHaversine(lat,lng,Number(points[index][0]),Number(points[index][1]));
  for(let i=index;i<points.length-1;i++){
    total+=navHaversine(Number(points[i][0]),Number(points[i][1]),Number(points[i+1][0]),Number(points[i+1][1]));
  }
  return total;
}
function navMakeMarker(){
  const el=document.createElement("div");
  el.className="nav-current-marker";
  el.innerHTML='<div class="nav-pulse"></div><div class="nav-car">🚐</div>';
  return el;
}
function navSetStatus(text,remaining,eta){
  const s=document.getElementById("navStatus");
  if(s)s.innerHTML=text;
  const r=document.getElementById("navRemaining");
  if(r)r.textContent=remaining!=null?`${(remaining/1000).toFixed(1)} km còn lại`:"";
  const e=document.getElementById("navEta");
  if(e)e.textContent=eta!=null?`≈ ${Math.max(1,Math.round(eta/60))} phút`:"";
}
function navUpdateRouteVisual(lat,lng,heading){
  const n=activeNavigation;
  if(!n?.map||!n.points?.length)return;
  const near=navNearestPoint(n.points,lat,lng);
  n.nearestIndex=near.index;
  const remaining=navRemainingDistance(n.points,near.index,lat,lng);
  const elapsed=(Date.now()-n.startedAt)/1000;
  const speedMps=n.lastSpeed>1?n.lastSpeed:Math.max(4,Number(n.routeTime||0)>0?(Number(n.routeDistance||0)/1000)/(Number(n.routeTime||0)/3600):8);
  const eta=remaining/Math.max(speedMps,4);
  const progress=n.routeDistance>0?Math.max(0,Math.min(100,(1-remaining/n.routeDistance)*100)):0;
  const status=remaining<35?"🟢 <b>Đã tới gần điểm đón</b>":`🚐 <b>Đang di chuyển</b> · ${Math.round(progress)}%`;
  navSetStatus(status,remaining,eta);
  const bar=document.getElementById("navProgressBar");
  if(bar)bar.style.width=`${progress}%`;

  if(n.marker){
    n.marker.setLngLat([lng,lat]);
    const node=n.marker.getElement();
    const deg=Number.isFinite(Number(heading))?Number(heading):n.lastHeading;
    if(Number.isFinite(deg))node.style.transform=`translate(-50%,-50%) rotate(${deg}deg)`;
  }
  // Hiển thị phần đường đã đi và phần còn lại khác nhau.
  if(n.map.getSource("route-completed") && n.map.getSource("route-remaining")){
    const pts=n.points;
    const completed=pts.slice(0,near.index+1).map(p=>[Number(p[1]),Number(p[0])]);
    completed.push([lng,lat]);
    const remainingPts=[[lng,lat],...pts.slice(near.index).map(p=>[Number(p[1]),Number(p[0])])];
    n.map.getSource("route-completed").setData({
      type:"Feature",geometry:{type:"LineString",coordinates:completed.length>=2?completed:[[lng,lat],[lng,lat]]},properties:{}
    });
    n.map.getSource("route-remaining").setData({
      type:"Feature",geometry:{type:"LineString",coordinates:remainingPts.length>=2?remainingPts:[[lng,lat],[lng,lat]]},properties:{}
    });
  }
  if(n.follow && n.map.easeTo){
    const cam={center:[lng,lat],zoom:17.2,pitch:48,duration:650,essential:true};
    if(Number.isFinite(Number(heading)) && Number(heading)>=0) cam.bearing=Number(heading);
    n.map.easeTo(cam);
  }
}
function navStop(){
  if(activeNavigation?.watchId!=null && navigator.geolocation){
    navigator.geolocation.clearWatch(activeNavigation.watchId);
  }
  if(activeNavigation){
    activeNavigation.running=false;
  }
  const btn=document.getElementById("navStartBtn");
  if(btn){btn.textContent="▶️ Bắt đầu đi";btn.disabled=false;}
  const stop=document.getElementById("navStopBtn");if(stop)stop.hidden=true;
  const follow=document.getElementById("navFollowBtn");if(follow)follow.hidden=true;
  navSetStatus("⏸️ Chưa bắt đầu dẫn đường",null,null);
}
function navStart(){
  const n=activeNavigation;
  if(!n)return;
  if(!navigator.geolocation)return alert("Thiết bị không hỗ trợ GPS.");
  if(n.running)return;
  n.running=true;n.startedAt=Date.now();n.follow=true;
  if(n.map){
    try{
      n.map.easeTo({center:[n.routeOrigin.lng,n.routeOrigin.lat],zoom:17.2,pitch:48,bearing:Number.isFinite(n.lastHeading)?n.lastHeading:0,duration:900,essential:true});
    }catch(e){}
  }
  const btn=document.getElementById("navStartBtn");if(btn){btn.textContent="🟢 Đang dẫn đường";btn.disabled=true;}
  const stop=document.getElementById("navStopBtn");if(stop)stop.hidden=false;
  const follow=document.getElementById("navFollowBtn");if(follow)follow.hidden=false;
  navSetStatus("📍 <b>Đang lấy vị trí GPS...</b>",null,null);
  n.watchId=navigator.geolocation.watchPosition(pos=>{
    const c=pos.coords;
    const lat=Number(c.latitude),lng=Number(c.longitude);
    if(!validLatLng(lat,lng))return;
    if(Number.isFinite(c.speed)&&c.speed>=0)n.lastSpeed=c.speed;
    if(Number.isFinite(c.heading)&&c.heading>=0)n.lastHeading=c.heading;
    navUpdateRouteVisual(lat,lng,n.lastHeading);
  },err=>{
    const m={1:"Bạn chưa cho phép GPS.",2:"Không xác định được vị trí.",3:"GPS phản hồi quá lâu."};
    navSetStatus("⚠️ "+(m[err.code]||err.message||"Không lấy được GPS."),null,null);
  },{enableHighAccuracy:true,maximumAge:1000,timeout:15000});
}
function navToggleFollow(){
  if(!activeNavigation)return;
  activeNavigation.follow=!activeNavigation.follow;
  const b=document.getElementById("navFollowBtn");
  if(b)b.textContent=activeNavigation.follow?"🎯 Theo dõi: BẬT":"🎯 Theo dõi: TẮT";
}
async function mapsTrip(id){
  navStop();
  const t=trips.find(x=>String(x.id)===String(id));if(!t)return;
  const dlat=Number(t.pickup_lat),dlng=Number(t.pickup_lng);
  if(!Number.isFinite(dlat)||!Number.isFinite(dlng)){return alert("Khách này chưa có tọa độ điểm đón. Hãy chọn lại địa chỉ từ gợi ý VIETMAP ở phần Thêm khách.");}
  if(!VIETMAP_API_KEY)return alert("Chưa cấu hình VIETMAP API Key.");
  const current=await new Promise(resolve=>{
    if(!navigator.geolocation)return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p=>resolve({lat:p.coords.latitude,lng:p.coords.longitude}),
      ()=>resolve(null),
      {enableHighAccuracy:true,timeout:10000,maximumAge:5000}
    );
  });
  const origin=current||{lat:21.0285,lng:105.8542};
  try{
    await loadVietMapGL();
    const path=await routeWithVietMap(origin.lat,origin.lng,dlat,dlng);
    if(!path||!Array.isArray(path.points)||path.points.length<2)throw Error("Không có hình học tuyến đường.");

    $("content").innerHTML=`
      <div class="card nav-card">
        <div class="waiting-list-head">
          <div>
            <h3>🗺️ Dẫn đường tới điểm đón</h3>
            <span class="muted">📍 ${esc(t.pickup||"")} · 🚗 VIETMAP Route v4</span>
          </div>
          <button class="btn ghost" onclick="navStop();dashboard()">← Quay lại</button>
        </div>
        <div class="nav-controls">
          <button id="navStartBtn" class="btn primary nav-start-big" onclick="navStart()">▶️ BẮT ĐẦU ĐI</button>
          <button id="navStopBtn" class="btn ghost" onclick="navStop()" hidden>⏹️ Dừng</button>
          <button id="navFollowBtn" class="btn ghost" onclick="navToggleFollow()" hidden>🎯 Theo dõi: BẬT</button>
        </div>
        <div class="nav-status-box">
          <div id="navStatus">⏸️ <b>Chưa bắt đầu dẫn đường</b></div>
          <div class="nav-stats"><span id="navRemaining">${(Number(path.distance||0)/1000).toFixed(1)} km</span><span id="navEta">≈ ${Math.max(1,Math.round(Number(path.time||0)/60000))} phút</span></div>
          <div class="nav-progress"><div id="navProgressBar"></div></div>
        </div>
        <div class="nav-map-wrap">
          <div id="routeMap" class="nav-map"></div>
          <div class="nav-map-help">🧭 Khi bắt đầu đi, bản đồ sẽ tự bám theo xe và phóng to đường phía trước.</div>
        </div>
        <div class="route-summary"><b>📏 Tổng tuyến ${ (Number(path.distance||0)/1000).toFixed(1)} km</b> · ⏱️ ${Math.max(1,Math.round(Number(path.time||0)/60000))} phút</div>
        <details class="route-details">
          <summary>📋 Xem các chặng đường</summary>
          <div class="route-instructions">${(path.instructions||[]).slice(0,30).map((x,i)=>`<div><b>${i+1}.</b> ${esc(x.text||x.street_name||"Tiếp tục")} <span class="muted">(${Math.round(Number(x.distance||0))} m)</span></div>`).join("")}</div>
        </details>
      </div>`;

    const map=new vietmapgl.Map({
      container:"routeMap",
      style:`${VIETMAP_STYLE_URL}?apikey=${encodeURIComponent(VIETMAP_API_KEY)}`,
      center:[origin.lng,origin.lat],
      zoom:16.2,
      pitch:35,
      bearing:0,
      attributionControl:true
    });
    map.addControl(new vietmapgl.NavigationControl({showCompass:true}),"top-right");

    activeNavigation={
      map,trip:t,points:path.points,routeDistance:Number(path.distance||0),
      routeTime:Number(path.time||0),routeOrigin:origin,routeDest:{lat:dlat,lng:dlng},
      marker:null,watchId:null,running:false,follow:true,nearestIndex:0,lastSpeed:0,lastHeading:0,startedAt:0
    };

    map.on("dragstart",()=>{if(activeNavigation)activeNavigation.follow=false;});
    map.on("load",()=>{
      const coords=path.points.map(p=>[Number(p[1]),Number(p[0])]).filter(c=>validLatLng(c[1],c[0]));
      if(coords.length<2)return;
      const geo={type:"Feature",geometry:{type:"LineString",coordinates:coords},properties:{}};

      map.addSource("route-remaining",{type:"geojson",data:geo});
      map.addLayer({id:"route-remaining-line",type:"line",source:"route-remaining",
        paint:{"line-color":"#1976d2","line-width":7,"line-opacity":0.95}});

      map.addSource("route-completed",{type:"geojson",data:{
        type:"Feature",geometry:{type:"LineString",coordinates:[coords[0],coords[0]]},properties:{}
      }});
      map.addLayer({id:"route-completed-line",type:"line",source:"route-completed",
        paint:{"line-color":"#9aa4ad","line-width":7,"line-opacity":0.75}});

      const originMarker=document.createElement("div");
      originMarker.className="nav-origin-marker";
      originMarker.innerHTML="🚐";
      new vietmapgl.Marker({element:originMarker}).setLngLat([origin.lng,origin.lat]).addTo(map);

      const destMarker=document.createElement("div");
      destMarker.className="nav-dest-marker";
      destMarker.innerHTML="📍";
      new vietmapgl.Marker({element:destMarker}).setLngLat([dlng,dlat]).addTo(map);

      const car=navMakeMarker();
      activeNavigation.marker=new vietmapgl.Marker({element:car,anchor:"center"})
        .setLngLat([origin.lng,origin.lat]).addTo(map);

      // Không fit toàn bộ tuyến dài (ví dụ 100+ km), vì sẽ làm đường quá nhỏ.
      // Chỉ nhìn gần vị trí hiện tại; khi bấm Bắt đầu đi, camera chuyển sang chế độ dẫn đường.
      map.easeTo({center:[origin.lng,origin.lat],zoom:16.2,pitch:35,duration:700,essential:true});
    });
  }catch(e){
    navStop();
    alert(e.message||"Không thể lập tuyến VIETMAP.");
  }
}


function updateDriverMapMarkers(fit){if(typeof updateVietMapDriverMarkers==="function")return updateVietMapDriverMarkers(fit);}

async function staffList(filter=""){let {data,error}=await sb.from("profiles").select("*").order("role").order("name");if(error)return alert(error.message);let rows=(data||[]).filter(u=>!filter||u.role===filter);$("content").innerHTML=`<div class="card"><div class="waiting-list-head"><div><h3>${filter==="driver"?"🚐 Quản lý lái xe":"👥 Quản lý nhân viên"}</h3><span class="muted">Thêm, sửa, khóa/mở khóa hoặc xóa tài khoản.</span></div><button class="btn primary" onclick="staffForm('${filter||""}')">＋ Thêm ${filter==="driver"?"lái xe":"nhân viên"}</button></div>${rows.map(u=>`<div class="trip"><div class="head"><div><b>${esc(u.name)}</b><br><span class="muted">${esc(u.phone||"")} · ${u.role==="driver"?"🚐 Lái xe":"👨‍💼 Điều hành"}</span></div><span class="badge ${u.active?"done":"cancel"}">${u.active?"Đang hoạt động":"Đã khóa"}</span></div><div class="actions"><button class="btn ghost" onclick='staffEditForm(${JSON.stringify(u).replace(/'/g,"&#39;")})'>✏️ Sửa</button><button class="btn ghost" onclick="toggleStaff('${u.id}',${!u.active})">${u.active?"🔒 Khóa":"🔓 Mở khóa"}</button><button class="btn ghost" onclick="resetPass('${u.id}')">🔑 Mật khẩu</button><button class="btn danger" onclick="deleteStaff('${u.id}','${esc(u.name)}')">🗑️ Xóa</button></div></div>`).join("")||`<p class="muted">Chưa có dữ liệu.</p>`}</div>`}
function staffForm(filter=""){ $("content").innerHTML=`<div class="card"><h3>Thêm nhân viên</h3><form onsubmit="createStaff(event)"><div class="field"><label>Họ và tên</label><input id="sn" required></div><div class="field"><label>Email đăng nhập</label><input id="se" type="email" required></div><div class="field"><label>Số điện thoại</label><input id="sp"></div><div class="field"><label>Mật khẩu ban đầu</label><input id="sx" type="password" minlength="6" required></div><div class="field"><label>Vai trò</label><select id="sr"><option value="driver" ${filter==="driver"?"selected":""}>Lái xe</option><option value="dispatcher" ${filter!=="driver"?"selected":""}>Điều hành</option></select></div><button class="btn primary">Tạo tài khoản</button></form></div>`}
async function manage(body){let {data:{session}}=await sb.auth.getSession();let r=await fetch(window.SUPABASE_URL+"/functions/v1/manage-user",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},body:JSON.stringify(body)});let j=await r.json();if(!r.ok)throw Error(j.error||"Không thực hiện được");return j}
async function createStaff(e){e.preventDefault();try{await manage({action:"create",name:$("sn").value,email:$("se").value,phone:$("sp").value,password:$("sx").value,role:$("sr").value});alert("Đã tạo tài khoản");staffList()}catch(e){alert(e.message)}}
async function toggleStaff(id,active){if(id===me.id)return alert("Không nên tự khóa tài khoản đang đăng nhập.");try{await manage({action:"update",id,active});staffList()}catch(e){alert(e.message)}}
async function resetPass(id){let p=prompt("Nhập mật khẩu mới (ít nhất 6 ký tự):");if(!p)return;if(p.length<6)return alert("Mật khẩu phải có ít nhất 6 ký tự");try{await manage({action:"reset-password",id,password:p});alert("Đã đặt lại mật khẩu")}catch(e){alert(e.message)}}
function deliveryLocalDateKey(value){
 const d=value instanceof Date?value:new Date(value);if(!Number.isFinite(d.getTime()))return '';
 // Hàng hóa dùng ngày lịch Việt Nam, không phụ thuộc múi giờ của trình duyệt.
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
 const part=k=>parts.find(x=>x.type===k)?.value||'';
 return `${part('year')}-${part('month')}-${part('day')}`;
}
function deliveryVietnamDateTime(value){
 if(!value)return '--/-- --:--';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '--/-- --:--';
 return new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
}
/* ================= V7.7.8 - ĐƠN GỬI/NHẬN ĐỘC LẬP ================= */
/* Đây là module mới độc lập, không khôi phục module Hàng hóa cũ. */
async function deliveryOrders({quiet=false}={}){
 if(!me||!(["dispatcher","driver"].includes(me.role)))return alert("Bạn chưa được cấp quyền sử dụng mục Hàng hóa.");
 let orderQuery=sb.from("delivery_orders").select("id,created_at,sender_location,receiver_location,sender_phone,receiver_phone,item_type,trip_label,quantity,fare,cod_enabled,cod_amount,status,delivered,driver_id,created_by").order("created_at",{ascending:false}).limit(200);
 if(me.role==="driver") orderQuery=orderQuery.eq("driver_id",me.id);
 const q=await orderQuery;
 if(q.error){if(/delivery_orders|schema cache|does not exist/i.test(q.error.message||""))return alert("Cần chạy file V7.7.9_DELIVERY_CATALOGS.sql trong Supabase SQL Editor trước khi sử dụng.\n\n"+q.error.message);return alert(q.error.message)}
 const rows=q.data||[]; window.deliveryOrdersCache=rows;
 // Realtime refresh updates only the list, preserving search/date/status and avoiding a full page rebuild.
 if(quiet){
   const host=document.getElementById("deliveryOrderRows");
   if(host){host.innerHTML=groupedDeliveryOrderRowsHtml(rows);applyDeliveryFilters();}
   return;
 }
 const today=deliveryLocalDateKey(new Date());
 const todays=rows.filter(o=>deliveryLocalDateKey(o.created_at)===today);
 $("content").innerHTML=`<div class="cargo-mobile-page"><header class="cargo-mobile-head"><div><h2>📦 Hàng hóa</h2><p>Quản lý hàng hóa trên các chuyến xe</p></div><div class="cargo-head-actions"><button class="btn ghost" onclick="deliveryOrderHistory()">🕘 Lịch sử tạo đơn</button><button class="cargo-create-btn" onclick="deliveryOrderForm()">＋ Tạo đơn</button></div></header><div id="cargoReportSummary" class="cargo-report-summary"></div><div class="cargo-filters"><input id="cargoDateFilter" type="date" value="${today}" onchange="filterCargoMobile()"><select id="cargoStatusFilter" onchange="filterCargoMobile()"><option value="">Tất cả trạng thái</option><option value="cod">Có thu hộ</option><option value="nocod">Không thu hộ</option><option value="paid">Đã Thu</option><option value="office">Về VP</option></select></div><input class="cargo-search" id="deliverySearch" placeholder="⌕  Tìm mã đơn, nơi gửi, nơi nhận..." oninput="filterDeliveryOrders()"><div id="deliveryOrderRows" class="cargo-mobile-list">${groupedDeliveryOrderRowsHtml(rows)}</div><nav class="cargo-bottom-nav"><button onclick="dashboard()"><span>🏠</span><small>Công việc</small></button><button class="active" onclick="deliveryOrders()"><span>📦</span><small>Hàng hóa</small></button><button onclick="tripPlanList()"><span>▥</span><small>Báo cáo</small></button><button onclick="staffList()"><span>⚙️</span><small>Cài đặt</small></button></nav></div>`;
 applyDeliveryFilters();
}
function deliveryMoney(value){return (Number(value)||0).toLocaleString('vi-VN')+' đ';}
function deliveryTotals(items){
 const sum=arr=>arr.reduce((n,o)=>n+(Number(o.fare)||0),0);
 const cod=arr=>arr.reduce((n,o)=>n+(o.cod_enabled?(Number(o.cod_amount)||0):0),0);
 const paid=items.filter(o=>o.status==='Đã Thu'&&o.delivered),office=items.filter(o=>o.status==='Về VP'&&o.delivered);
 return {count:items.length,paidFare:sum(paid),paidCod:cod(paid),officeFare:sum(office),officeCod:cod(office),fare:sum(items),cod:cod(items)};
}
function renderDeliveryReport(items){
 const t=deliveryTotals(items);
 const host=$('cargoReportSummary');if(!host)return;
 host.innerHTML=`<div class="cargo-report-main"><span>📦 Tổng đơn <b>${t.count}</b></span><span>💵 Tổng cước <b>${deliveryMoney(t.fare)}</b></span><span>📥 Tổng thu hộ <b>${deliveryMoney(t.cod)}</b></span></div><div class="cargo-report-status"><span class="report-paid">✓ Đã thu · Cước <b>${deliveryMoney(t.paidFare)}</b> · Thu hộ <b>${deliveryMoney(t.paidCod)}</b></span><span class="report-office">↩ Về VP · Cước <b>${deliveryMoney(t.officeFare)}</b> · Thu hộ <b>${deliveryMoney(t.officeCod)}</b></span></div>`;
}
function groupedDeliveryOrderRowsHtml(rows){
 const groups={};
 (rows||[]).forEach(o=>{const key=o.trip_label||'Chưa gán chuyến';(groups[key] ||= []).push(o)});
 const html=Object.entries(groups).map(([trip,items])=>{
   const t=deliveryTotals(items);
   return `<section class="delivery-trip-group" data-trip-group="${esc(trip)}"><header class="delivery-trip-group-head"><div class="delivery-trip-group-title">🚌 ${esc(trip)}</div><div class="delivery-trip-group-totals"><span class="trip-count">📦 <b>${t.count}</b> đơn</span><span class="trip-paid">✓ Đã thu · Cước <b>${deliveryMoney(t.paidFare)}</b> · Thu hộ <b>${deliveryMoney(t.paidCod)}</b></span><span class="trip-office">↩ Về VP · Cước <b>${deliveryMoney(t.officeFare)}</b> · Thu hộ <b>${deliveryMoney(t.officeCod)}</b></span></div></header><div class="delivery-trip-group-orders">${deliveryOrderRowsHtml(items)}</div></section>`;
 }).join('');
 return html||'<p class="muted">Chưa có đơn hàng.</p>';
}
function deliveryOrderRowsHtml(rows){
 return (rows||[]).map(o=>`<article class="cargo-mobile-card delivery-order-row" data-search="${esc([o.id,o.sender_phone,o.receiver_phone,o.sender_location,o.receiver_location,o.item_type,o.trip_label].join(" ").toLowerCase())}" data-date="${esc(deliveryLocalDateKey(o.created_at))}" data-cod="${o.cod_enabled?'cod':'nocod'}" data-status="${o.status==='Đã Thu'?'paid':o.status==='Về VP'?'office':'open'}" data-fare="${Number(o.fare)||0}" data-cod-amount="${o.cod_enabled?(Number(o.cod_amount)||0):0}" data-delivered="${o.delivered?'1':'0'}" data-order-id="${Number(o.id)}" data-trip="${esc(o.trip_label||'Chưa gán chuyến')}" data-sender="${esc(o.sender_location||'—')}" data-receiver="${esc(o.receiver_location||'—')}"><div class="cargo-card-top"><span class="cargo-time">◷ ${deliveryVietnamDateTime(o.created_at)}</span><span class="cargo-status">🚌 ${esc(o.trip_label||"Chưa gán chuyến")}${o.status?` · ${esc(o.status)}`:''}</span></div>${me?.role==="dispatcher"?`<button class="cargo-delete-btn" onclick="deleteDeliveryOrder(${Number(o.id)})" aria-label="Xóa đơn">🗑</button>`:""}<div class="cargo-route-mini cargo-route-full"><div class="cargo-route-contact"><div class="cargo-location-phone"><div class="cargo-location-title"><small>📍 Nơi gửi</small><b>${esc(o.sender_location||'—')}</b></div><div class="cargo-phone-line"><span>☎ ${esc(o.sender_phone||'Chưa có SĐT')}</span>${o.sender_phone?`<a href="tel:${esc(o.sender_phone)}" aria-label="Gọi nơi gửi">Gọi</a>`:''}</div></div></div><div class="cargo-route-contact"><div class="cargo-location-phone"><div class="cargo-location-title"><small>📍 Nơi nhận</small><b>${esc(o.receiver_location||'—')}</b></div><div class="cargo-phone-line"><span>☎ ${esc(o.receiver_phone||'Chưa có SĐT')}</span>${o.receiver_phone?`<a href="tel:${esc(o.receiver_phone)}" aria-label="Gọi nơi nhận">Gọi</a>`:''}</div></div></div></div><div class="cargo-action-row"><span class="cargo-qty">SL<br><b>${Number(o.quantity)||1}</b></span><span class="cargo-fare-mini">Cước<br><b>${Number(o.fare||0).toLocaleString('vi-VN')}</b></span><span class="cargo-cod-mini">Thu hộ<br><b>${o.cod_enabled?Number(o.cod_amount||0).toLocaleString('vi-VN'):'0'} đ</b></span><span class="cargo-doc-mini">📦 ${esc(o.item_type||'Hàng hóa')}</span>${o.status==='Về VP'?'':`<button class="cargo-action-btn paid ${o.status==='Đã Thu'?'is-selected':''}" ${o.status==='Đã Thu'?'disabled aria-pressed="true"':'onclick="updateDeliveryOrderStatus('+Number(o.id)+',\'Đã Thu\')"'}>✓ Đã Thu</button>`}${o.status==='Đã Thu'?'':`<button class="cargo-action-btn office ${o.status==='Về VP'?'is-selected':''}" ${o.status==='Về VP'?'disabled aria-pressed="true"':'onclick="updateDeliveryOrderStatus('+Number(o.id)+',\'Về VP\')"'}>↩ Về VP</button>`}${['Đã Thu','Về VP'].includes(o.status)?`<button class="cargo-action-btn delivered ${o.delivered?'is-selected':''}" ${o.delivered?'disabled aria-pressed="true"':'onclick="updateDeliveryOrderDelivered('+Number(o.id)+')"'}>${o.delivered?'✓ Đã trả':'✓ Đã trả hàng'}</button>`:''}</div><button type="button" class="cargo-photo-slot" onclick="openDeliveryPhoto(${Number(o.id)})" aria-label="Mở ảnh hàng">📷 Xem ảnh hàng</button></article>`).join('')||'<p class="muted">Chưa có đơn hàng.</p>';
}
async function openDeliveryPhoto(id){
 let src=window.deliveryPhotoCache?.[String(id)];
 if(!src){const r=await sb.from("delivery_orders").select("photo_data").eq("id",id).maybeSingle();if(r.error)return alert("Không tải được ảnh: "+r.error.message);src=r.data?.photo_data;if(!src)return alert("Đơn hàng chưa có ảnh.");window.deliveryPhotoCache=window.deliveryPhotoCache||{};window.deliveryPhotoCache[String(id)]=src;}
 let modal=document.getElementById('deliveryPhotoModal');if(!modal){modal=document.createElement('div');modal.id='deliveryPhotoModal';modal.className='delivery-photo-modal';modal.innerHTML='<button type="button" aria-label="Đóng ảnh" onclick="this.parentElement.remove()">✕</button><img alt="Ảnh hàng hóa phóng to">';modal.addEventListener('click',e=>{if(e.target===modal)modal.remove()});document.body.appendChild(modal)}modal.querySelector('img').src=src;}
async function updateDeliveryOrderStatus(id,status){
 if(!me||!(["dispatcher","driver"].includes(me.role)))return alert("Bạn chưa được cấp quyền cập nhật trạng thái.");
 const changes=status==="Về VP"?{status,driver_id:null}:{status};
 let statusQuery=sb.from("delivery_orders").update(changes).eq("id",id);
 if(me.role==="driver") statusQuery=statusQuery.eq("driver_id",me.id);
 const r=await statusQuery.select("*");
 if(r.error){alert("Chưa cập nhật được trạng thái. Hãy chạy file V7.8.7_STATUS_COLUMN_FIX.sql trong Supabase SQL Editor rồi thử lại.\n\n"+r.error.message);return;}
 if(!r.data||!r.data.length){alert("Không có đơn nào được cập nhật. Kiểm tra quyền UPDATE (RLS) của bảng delivery_orders.");return;}
 const changed=r.data[0];
 const h=await sb.from('delivery_order_history').insert({order_id:Number(id),created_by:me.id,driver_id:changed.driver_id||null,trip_label:changed.trip_label||'',action:'status_changed',details:JSON.stringify({status}),created_at:new Date().toISOString()});
 if(h.error)console.warn('Không ghi được lịch sử trạng thái:',h.error.message);
 await deliveryOrders({quiet:true});
}
async function updateDeliveryOrderDelivered(id){
 if(!me||!(me.role==="dispatcher"||me.role==="driver"))return alert("Bạn chưa được cấp quyền cập nhật trạng thái.");
 let q=sb.from("delivery_orders").update({delivered:true}).eq("id",id).in("status",["Đã Thu","Về VP"]);
 if(me.role==="driver")q=q.eq("driver_id",me.id);
 const r=await q.select("*");
 if(r.error)return alert("Chưa cập nhật được trạng thái Đã trả. Hãy chạy file V7.11.7_CARGO_DELIVERED_RETURN.sql trong Supabase SQL Editor trước.\n\n"+r.error.message);
 if(!r.data||!r.data.length)return alert("Không có đơn nào được cập nhật. Kiểm tra trạng thái đơn và quyền cập nhật (RLS).");
 const changed=r.data[0];
 const h=await sb.from('delivery_order_history').insert({order_id:Number(id),created_by:me.id,driver_id:changed.driver_id||null,trip_label:changed.trip_label||'',action:'delivered',details:JSON.stringify({delivered:true}),created_at:new Date().toISOString()});
 if(h.error)console.warn('Không ghi được lịch sử đã trả:',h.error.message);
 await deliveryOrders({quiet:true});
}

function applyDeliveryFilters(){
 const date=$('cargoDateFilter')?.value||'',status=$('cargoStatusFilter')?.value||'',q=String($("deliverySearch")?.value||"").trim().toLowerCase();
 const all=[...document.querySelectorAll('.delivery-order-row')];
 all.forEach(el=>{const dateOk=!date||el.dataset.date===date,statusOk=!status||el.dataset.cod===status||el.dataset.status===status,searchOk=!q||String(el.dataset.search||'').includes(q);el.hidden=!(dateOk&&statusOk&&searchOk);});
 const visibleAll=all.filter(el=>!el.hidden);
 const totalFare=visibleAll.reduce((n,x)=>n+(Number(x.dataset.fare)||0),0),totalCod=visibleAll.reduce((n,x)=>n+(Number(x.dataset.codAmount)||0),0);
 const paidRows=visibleAll.filter(x=>x.dataset.status==='paid'&&x.dataset.delivered==='1'),officeRows=visibleAll.filter(x=>x.dataset.status==='office'&&x.dataset.delivered==='1');
 const deliveredRows=visibleAll.filter(x=>x.dataset.delivered==='1'),undeliveredRows=visibleAll.filter(x=>x.dataset.delivered!=='1');
 const sumRows=(arr,key)=>arr.reduce((n,x)=>n+(Number(x.dataset[key])||0),0);
 const host=$('cargoReportSummary');if(host)host.innerHTML=`<div class="cargo-report-main"><span>📦 Tổng đơn <b>${visibleAll.length}</b></span><span>💵 Tổng cước <b>${deliveryMoney(totalFare)}</b></span><span>📥 Tổng thu hộ <b>${deliveryMoney(totalCod)}</b></span></div><div class="cargo-report-status"><span class="report-paid">✓ Đã thu (đã trả hàng) · Cước <b>${deliveryMoney(sumRows(paidRows,'fare'))}</b> · Thu hộ <b>${deliveryMoney(sumRows(paidRows,'codAmount'))}</b></span><span class="report-office">↩ Về VP (đã trả hàng) · Cước <b>${deliveryMoney(sumRows(officeRows,'fare'))}</b> · Thu hộ <b>${deliveryMoney(sumRows(officeRows,'codAmount'))}</b></span></div><div class="cargo-report-delivery"><button type="button" class="cargo-report-toggle delivered" onclick="toggleCargoReportList('delivered')">✓ Đã trả hàng <b>${deliveredRows.length}</b></button><button type="button" class="cargo-report-toggle undelivered" onclick="toggleCargoReportList('undelivered')">⏳ Chưa trả hàng <b>${undeliveredRows.length}</b></button></div><div id="cargoReportDetail" class="cargo-report-detail" hidden></div>`;
 document.querySelectorAll('.delivery-trip-group').forEach(g=>{
  const visible=[...g.querySelectorAll('.delivery-order-row:not([hidden])')];g.hidden=!visible.length;if(!visible.length)return;
  const sum=(arr,key)=>arr.reduce((n,x)=>n+(Number(x.dataset[key])||0),0),paid=visible.filter(x=>x.dataset.status==='paid'&&x.dataset.delivered==='1'),office=visible.filter(x=>x.dataset.status==='office'&&x.dataset.delivered==='1');
  const count=g.querySelector('.trip-count b');if(count)count.textContent=visible.length;
  const p=g.querySelector('.trip-paid');if(p)p.innerHTML=`✓ Đã thu · Cước <b>${deliveryMoney(sum(paid,'fare'))}</b> · Thu hộ <b>${deliveryMoney(sum(paid,'codAmount'))}</b>`;
  const o=g.querySelector('.trip-office');if(o)o.innerHTML=`↩ Về VP · Cước <b>${deliveryMoney(sum(office,'fare'))}</b> · Thu hộ <b>${deliveryMoney(sum(office,'codAmount'))}</b>`;
 });
}
function toggleCargoReportList(kind){
 const host=$('cargoReportDetail');if(!host)return;
 const current=host.dataset.kind===kind&&!host.hidden;
 if(current){host.hidden=true;host.dataset.kind='';return;}
 const rows=[...document.querySelectorAll('.delivery-order-row:not([hidden])')].filter(el=>kind==='delivered'?el.dataset.delivered==='1':el.dataset.delivered!=='1');
 host.dataset.kind=kind;host.hidden=false;
 host.innerHTML=`<h4>${kind==='delivered'?'Đơn đã trả hàng':'Đơn chưa trả hàng'} (${rows.length})</h4>${rows.map(el=>`<div class="cargo-report-detail-row"><b>#${esc(el.dataset.orderId)} · ${esc(el.dataset.trip)}</b><span>${esc(el.dataset.sender)} → ${esc(el.dataset.receiver)}</span><span>Cước ${deliveryMoney(el.dataset.fare)} · Thu hộ ${deliveryMoney(el.dataset.codAmount)}</span></div>`).join('')||'<p class="muted">Không có đơn.</p>'}`;
}
function filterCargoMobile(){applyDeliveryFilters();}
function filterDeliveryOrders(){applyDeliveryFilters();}
async function getDeliveryCatalog(kind){
 const table=kind==="location"?"delivery_locations":"delivery_item_types";
 const r=await sb.from(table).select("name").order("name");
 if(r.error){alert("Cần chạy SQL V7.7.9_DELIVERY_CATALOGS.sql trước.\n"+r.error.message);return []}
 return (r.data||[]).map(x=>x.name);
}
async function addDeliveryCatalog(kind){
 if(me?.role!=="dispatcher")return alert("Chỉ điều hành được chỉnh danh mục.");
 const label=kind==="location"?"điểm gửi/nhận":"loại hàng hóa";
 const value=prompt("Nhập tên "+label+" mới:");
 if(!value||!value.trim())return;
 const name=value.trim().replace(/\s+/g," ");
 const table=kind==="location"?"delivery_locations":"delivery_item_types";
 const r=await sb.from(table).upsert({name,created_by:me.id},{onConflict:"name"});
 if(r.error)return alert("Không thêm được "+label+": "+r.error.message);
 alert("Đã lưu "+label+". Có thể chọn trong danh sách.");
 deliveryOrderForm();
}
let deliveryDraftCount=0;
async function deliveryOrderForm(){
 if(!me||!(me.role==="dispatcher"||me.role==="driver"))return alert("Tài khoản không có quyền tạo đơn hàng.");
 const [locations,items]=await Promise.all([getDeliveryCatalog("location"),getDeliveryCatalog("item")]);
 try{
   const dr=await sb.from("profiles").select("id,name,phone,active").eq("role","driver").eq("active",true).order("name");
   if(dr.error)throw dr.error;
   window.deliveryDriverOptions=(dr.data||[]).map(d=>({id:d.id,name:d.name||d.phone||"Tài xế",phone:d.phone||""}));
   if(!window.deliveryDriverOptions.some(d=>String(d.id)===String(me.id)) && me.role==="driver") window.deliveryDriverOptions.push({id:me.id,name:me.name||me.phone||"Tài xế đang đăng nhập",phone:me.phone||""});
 }catch(e){window.deliveryDriverOptions=(drivers||[]).filter(d=>d.role==="driver"||d.active!==false).map(d=>({id:d.id,name:d.name||d.phone||"Tài xế",phone:d.phone||""}));}
 deliveryDraftCount=0;
 window.deliveryLocationCache=locations;window.deliveryItemCache=items;
 $("content").innerHTML=`<div class="delivery-mobile-page"><header class="delivery-mobile-head"><button class="delivery-back" type="button" onclick="deliveryOrders()">‹</button><div class="delivery-box-icon">📦</div><div><h2>Thêm đơn hàng</h2><p>Nhập nhanh nhiều đơn hàng cho cùng một lượt</p></div></header><div class="delivery-section-title"><b>Danh sách đơn hàng (<span id="deliveryDraftCount">0</span>)</b><button class="btn ghost" type="button" onclick="addDeliveryDraft()">＋ Thêm đơn hàng</button></div><datalist id="deliveryLocationOptions">${locations.map(x=>`<option value="${esc(x)}">`).join("")}</datalist><datalist id="deliveryItemOptions">${items.map(x=>`<option value="${esc(x)}">`).join("")}</datalist><div id="deliveryDraftRows"></div><button class="delivery-save-all" type="button" onclick="saveAllDeliveryDrafts()">✓ Lưu tất cả đơn hàng<small id="deliverySaveCount">(0 đơn hàng)</small></button><div class="delivery-manage-catalog"> <button type="button" class="btn ghost" onclick="addDeliveryCatalog('location')">＋ Thêm điểm gửi/nhận</button></div></div>`;
 addDeliveryDraft();
}
function addDeliveryDraft(){
 const root=$("deliveryDraftRows");if(!root)return;const id=++deliveryDraftCount;
 const card=document.createElement('section');card.className='delivery-draft-card';card.dataset.orderId=String(id);
 card.innerHTML=`<div class="delivery-draft-top delivery-draft-top-wide"><span class="delivery-number">${id}</span><label class="delivery-trip-inline">👤 Gán tài xế<select class="do-driver" required><option value="">Chọn tài xế phụ trách</option>${(window.deliveryDriverOptions||[]).filter(d=>me.role==="dispatcher"||String(d.id)===String(me.id)).map(d=>`<option value="${esc(d.id)}" ${String(d.id)===String(me.id)?"selected":""}>${esc(d.name)}${d.phone?` · ${esc(d.phone)}`:""}</option>`).join("")}</select></label><label class="delivery-camera-btn" title="Chụp ảnh hàng">📷 Chụp ảnh<input class="do-photo" type="file" accept="image/*" capture="environment" required onchange="previewDeliveryPhoto(${id},this)"></label><button type="button" class="delivery-delete" aria-label="Xóa đơn" onclick="removeDeliveryDraft(${id})">🗑</button></div><div class="delivery-route-row"><label class="delivery-location sender"><small>🟢 Nơi gửi</small><input class="do-sender" list="deliveryLocationOptions" placeholder="Chọn hoặc nhập điểm gửi" required maxlength="300"><div class="delivery-phone-inline"><input class="do-sphone" type="tel" placeholder="SĐT nơi gửi"><a class="delivery-call-link do-scall" href="#" hidden>☎ Gọi</a></div></label><label class="delivery-location receiver"><small>🔴 Nơi nhận</small><input class="do-receiver" list="deliveryLocationOptions" placeholder="Chọn hoặc nhập điểm nhận" required maxlength="300"><div class="delivery-phone-inline"><input class="do-rphone" type="tel" placeholder="SĐT nơi nhận"><a class="delivery-call-link do-rcall" href="#" hidden>☎ Gọi</a></div></label></div><div class="delivery-photo-row delivery-photo-preview-row"><small>Ảnh hàng (bắt buộc)</small><img class="do-photo-preview" id="deliveryPhotoPreview${id}" alt="Ảnh xem trước" hidden><span class="delivery-photo-hint">Chụp ảnh bằng nút 📷 ở trên</span></div><div class="delivery-bottom-row"><label>Số lượng<input class="do-qty" type="number" min="1" step="1" value="1" required></label><label>Giá cước (VNĐ)<input class="do-fare" type="number" min="0" step="1000" value="0" required></label><label class="delivery-cod-check"><span>Thu hộ</span><input class="do-cod" type="checkbox" onchange="toggleDraftCOD(${id})"></label><label class="delivery-cod-amount" id="deliveryCodWrap${id}" hidden>Số tiền thu hộ<input class="do-cod-amount" type="number" min="0" step="1000" value="0"></label></div>`
 const sp=card.querySelector(".do-sphone"),rp=card.querySelector(".do-rphone");sp.addEventListener("input",()=>{const a=card.querySelector(".do-scall");a.hidden=!sp.value.trim();a.href=sp.value.trim()?'tel:'+sp.value.trim():'#';});rp.addEventListener("input",()=>{const a=card.querySelector(".do-rcall");a.hidden=!rp.value.trim();a.href=rp.value.trim()?'tel:'+rp.value.trim():'#';});
 root.appendChild(card);updateDeliveryDraftCounts();
}
async function previewDeliveryPhoto(id,input){
 const img=$("deliveryPhotoPreview"+id),card=document.querySelector(`.delivery-draft-card[data-order-id="${id}"]`);
 if(!input.files||!input.files[0]){if(img){img.hidden=true;img.removeAttribute('src')}if(card)delete card.dataset.photoData;return;}
 const f=input.files[0];if(!f.type.startsWith('image/')){input.value='';return alert('Vui lòng chọn ảnh.');}
 if(f.size>12*1024*1024){input.value='';return alert('Ảnh gốc tối đa 12 MB.');}
 if(card){card.dataset.photoProcessing='1';delete card.dataset.photoData;}
 try{
   const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Không đọc được ảnh.'));reader.readAsDataURL(f);});
   const compressed=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{try{const max=1280,scale=Math.min(1,max/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));const w=Math.max(1,Math.round((image.naturalWidth||image.width)*scale)),h=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Không thể xử lý ảnh trên thiết bị này.');ctx.drawImage(image,0,0,w,h);resolve(canvas.toDataURL('image/jpeg',0.72));}catch(e){reject(e);}};image.onerror=()=>reject(new Error('Không đọc được định dạng ảnh.'));image.src=dataUrl;});
   if(card)card.dataset.photoData=compressed;if(img){img.src=compressed;img.hidden=false;}
 }catch(e){input.value='';if(card)delete card.dataset.photoData;alert('Không nén được ảnh: '+(e.message||e));}
 finally{if(card)delete card.dataset.photoProcessing;}
}
function removeDeliveryDraft(id){const el=document.querySelector(`.delivery-draft-card[data-order-id="${id}"]`);if(el)el.remove();document.querySelectorAll('.delivery-draft-card').forEach((el,i)=>{const n=el.querySelector('.delivery-number');if(n)n.textContent=i+1});updateDeliveryDraftCounts();}
function updateDeliveryDraftCounts(){const n=document.querySelectorAll('.delivery-draft-card').length;const a=$("deliveryDraftCount"),b=$("deliverySaveCount");if(a)a.textContent=n;if(b)b.textContent=`(${n} đơn hàng)`;}
function toggleDraftCOD(id){const card=document.querySelector(`.delivery-draft-card[data-order-id="${id}"]`);const wrap=$("deliveryCodWrap"+id);if(wrap)wrap.hidden=!card?.querySelector('.do-cod')?.checked;}
function normalizeDeliveryPhone(raw){
 const input=String(raw||'').trim();
 if(!input)return {ok:false,value:'',message:'Vui lòng nhập số điện thoại.'};
 // Cho phép khoảng trắng giữa các chữ số; lưu về dạng chuẩn không có khoảng trắng.
 const value=input.replace(/[\s().-]/g,'');
 if(/^0[0-9]{9}$/.test(value))return {ok:true,value};
 // Dạng quốc tế +84 thay cho số 0 đầu: +84 và 9 chữ số còn lại.
 if(/^\+84[0-9]{9}$/.test(value))return {ok:true,value};
 return {ok:false,value,message:'Số điện thoại phải có 10 chữ số bắt đầu bằng 0 (ví dụ 0912 345 678) hoặc dạng quốc tế +84 (ví dụ +84 912 345 678).'};
}
async function saveAllDeliveryDrafts(){
 if(!me||!(me.role==="dispatcher"||me.role==="driver"))return alert("Tài khoản không có quyền tạo đơn.");
 const cards=[...document.querySelectorAll('.delivery-draft-card')];if(!cards.length)return alert('Hãy thêm ít nhất một đơn hàng.');
 const orders=[];
 for(const c of cards){const get=s=>c.querySelector(s);const sender=get('.do-sender').value.trim(),receiver=get('.do-receiver').value.trim(),itemType="Hàng hóa",qty=Number(get('.do-qty').value),fare=Number(get('.do-fare').value),cod=!!get('.do-cod').checked,codAmount=cod?Number(get('.do-cod-amount').value||0):0;
 if(c.dataset.photoProcessing)return alert('Đang xử lý ảnh, vui lòng đợi một chút rồi lưu lại.');const driverSelect=get('.do-driver'),targetDriver=(window.deliveryDriverOptions||[]).find(d=>String(d.id)===String(driverSelect.value)),photo=c.dataset.photoData||'';if(!sender||!receiver||!targetDriver)return alert('Vui lòng nhập nơi gửi, nơi nhận và gán tài xế cho tất cả đơn.');if(me.role==='driver'&&String(targetDriver.id)!==String(me.id))return alert('Tài xế chỉ được tạo đơn cho chính tài khoản đang đăng nhập.');const senderPhone=normalizeDeliveryPhone(get('.do-sphone').value),receiverPhone=normalizeDeliveryPhone(get('.do-rphone').value);if(!senderPhone.ok){get('.do-sphone').focus();return alert('SĐT nơi gửi: '+senderPhone.message);}if(!receiverPhone.ok){get('.do-rphone').focus();return alert('SĐT nơi nhận: '+receiverPhone.message);}if(!photo)return alert('Mỗi đơn hàng bắt buộc phải chụp hoặc chọn ảnh hàng hóa.');
 if(!Number.isInteger(qty)||qty<1||!Number.isFinite(fare)||fare<0||!Number.isFinite(codAmount)||codAmount<0)return alert('Vui lòng kiểm tra số lượng, cước và tiền thu hộ.');
 const targetDriverId=targetDriver.id;
 const assignedLabel='Tài xế: '+targetDriver.name;
 orders.push({sender_location:sender,receiver_location:receiver,item_type:itemType,trip_label:assignedLabel,trip_id:null,photo_data:photo,sender_phone:senderPhone.value,receiver_phone:receiverPhone.value,quantity:qty,fare,cod_enabled:cod,cod_amount:codAmount,created_by:me.id,driver_id:targetDriverId});}
 const btn=document.querySelector('.delivery-save-all');if(btn){btn.disabled=true;btn.innerHTML='Đang lưu đơn hàng…';}
 try{
 if(me.role==="dispatcher"){
   const catalogs=new Map();for(const o of orders){catalogs.set('delivery_locations|'+o.sender_location,{table:'delivery_locations',name:o.sender_location});catalogs.set('delivery_locations|'+o.receiver_location,{table:'delivery_locations',name:o.receiver_location});}
   const catalogResults=await Promise.all([...catalogs.values()].map(v=>sb.from(v.table).upsert({name:v.name,created_by:me.id},{onConflict:'name'})));const catalogError=catalogResults.find(r=>r.error);if(catalogError)throw new Error('Không lưu được danh mục: '+catalogError.error.message);
 }
 const r=await sb.from('delivery_orders').insert(orders).select();
 if(r.error)throw new Error('Không lưu được đơn: '+r.error.message+'\nHãy chạy V7.10.0_FIX_DELIVERY_ORDER_INSERT_RLS.sql trong Supabase SQL Editor, sau đó đăng xuất/đăng nhập lại.');
 const saved=r.data||[];
 if(saved.length){
   const logs=saved.map(o=>({order_id:o.id,created_by:me.id,driver_id:o.driver_id||null,trip_label:o.trip_label||'',action:'created',details:JSON.stringify({sender_location:o.sender_location,receiver_location:o.receiver_location,fare:o.fare,quantity:o.quantity}),created_at:new Date().toISOString()}));
   sb.from('delivery_order_history').insert(logs).then(hr=>{if(hr.error)console.warn('Đơn đã lưu nhưng chưa ghi lịch sử:',hr.error.message)}).catch(e=>console.warn('Không ghi được lịch sử:',e));
 }
 alert(`Đã lưu thành công ${orders.length} đơn gửi/nhận.`);deliveryOrders();
 }catch(e){alert(e.message||String(e));if(btn){btn.disabled=false;btn.innerHTML='✓ Lưu tất cả đơn hàng<small>('+orders.length+' đơn hàng)</small>';}}
}


async function deliveryOrderHistory(){
 if(!me||!(["dispatcher","driver"].includes(me.role)))return;
 let q=sb.from('delivery_order_history').select('*').order('created_at',{ascending:false}).limit(300);
 if(me.role==='driver')q=q.eq('created_by',me.id);
 const r=await q;
 if(r.error)return alert('Không tải được lịch sử. Hãy chạy V7.9.6_TRIP_CARGO_SCOPE.sql.\\n'+r.error.message);
 const rows=r.data||[];
 $("content").innerHTML=`<div class="delivery-mobile-page"><header class="delivery-mobile-head"><button class="delivery-back" type="button" onclick="deliveryOrders()">‹</button><div class="delivery-box-icon">🕘</div><div><h2>Lịch sử tạo đơn</h2><p>Theo dõi người tạo, chuyến xe và thời điểm thao tác</p></div></header>${rows.map(x=>`<article class="cargo-mobile-card"><b>📦 Đơn #${Number(x.order_id)||'—'} · ${esc(x.trip_label||'Chưa gán chuyến')}</b><div>${x.action==='created'?'➕ Tạo đơn':'🔄 Cập nhật trạng thái'}</div><small>${x.created_at?new Date(x.created_at).toLocaleString('vi-VN'):'—'}</small><div class="muted">${esc(x.details||'')}</div></article>`).join('')||'<p class="muted">Chưa có lịch sử tạo đơn.</p>'}<button class="btn ghost" onclick="deliveryOrders()">← Quay lại Hàng hóa</button></div>`;
}

async function deleteDeliveryOrder(id){if(me?.role!=="dispatcher")return alert("Không có quyền xóa.");if(!confirm("Xóa đơn #"+id+"?"))return;const r=await sb.from("delivery_orders").delete().eq("id",id);if(r.error)return alert(r.error.message);window.deliveryOrdersCache=(window.deliveryOrdersCache||[]).filter(o=>String(o.id)!==String(id));const host=document.getElementById("deliveryOrderRows");if(host){host.innerHTML=groupedDeliveryOrderRowsHtml(window.deliveryOrdersCache);applyDeliveryFilters();}deliveryOrders({quiet:true});}

/* ================= V7.4.0 - QUẢN LÝ HÀNG HÓA CƠ BẢN ================= */
/* V7.7.6: Cargo module removed; V7.7.8 adds a separate delivery-order feature. */

/* Supabase bootstrap */
(async()=>{
  const cfg=supabaseConfig();
  if(!cfg.url||!cfg.key)return supabaseSetup();
  window.SUPABASE_URL=cfg.url;
  window.SUPABASE_ANON_KEY=cfg.key;
  try{
    sb=createClient(cfg.url,cfg.key);
    const {data:{session}}=await sb.auth.getSession();
    if(session)await load();else login();
  }catch(e){
    console.error("Supabase init:",e);
    alert("Không thể kết nối Supabase: "+(e?.message||e));
    supabaseSetup();
  }
})();
