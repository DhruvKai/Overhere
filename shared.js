"use strict";
/* What every page's script uses: config.js, then this, then the page's own script. */
const CFG=window.APP_CONFIG||{};
/* the database's address, without the /rest/v1 or the slash it may have been pasted with */
const SB_URL=(CFG.SUPABASE_URL||'').replace(/\/+$/,'').replace(/\/rest\/v1$/,'');
/* text made safe to put into HTML */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* Phone numbers: 10 digits after +91, shown as "98765 43210". A pasted "+91 98765 43210" or "098765 43210" loses its prefix. */
const phoneDigits=s=>{const d=s.replace(/\D/g,'');return (d.length>10?d.replace(/^(91|0)(?=\d{10}$)/,''):d).slice(0,10)};
const phoneProblem=n=>!n?'Enter your mobile number':n.length<10?'Enter all 10 digits':!/^[6-9]/.test(n)?'Indian mobile numbers start with 6, 7, 8 or 9':'';
