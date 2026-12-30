"use strict";
const $=id=>document.getElementById(id);
const initialState=()=>({reference:"",image:"",memory:"",personality:"",scene:"",messages:[],usage:null,aiConfigured:false,imageProvider:"",imageConfigured:false,imagePending:false});
let state=initialState();
let authenticated=false,sessionEpoch=0,chatBusy=false,imageBusy=false,settingsBusy=false,referenceBusy=false,avatarVersion=0,imageRun=0,voices=[],lastUtterance=null;
const synth=window.speechSynthesis;
function note(id,message="",error=false){const el=$(id);el.textContent=message;el.classList.toggle("error",error);}
function pref(key,value){try{if(value===undefined)return localStorage.getItem("ani_"+key);localStorage.setItem("ani_"+key,String(value));}catch{}return null;}
function setLogin(message="",error=false){
  authenticated=false;sessionEpoch++;imageRun++;state=initialState();
  chatBusy=imageBusy=settingsBusy=referenceBusy=false;avatarVersion++;
  $("avatar").removeAttribute("src");$("avatar").hidden=true;$("avatar-placeholder").hidden=false;
  $("avatar").classList.remove("visible");$("reference-image").removeAttribute("src");$("reference-image").hidden=true;
  $("messages").replaceChildren();$("memory").value="";$("personality").value="";$("scene-prompt").value="";$("message").value="";
  $("app-view").hidden=true;$("login-view").hidden=false;if($("settings-dialog").open)$("settings-dialog").close();
  $("login-button").disabled=false;note("login-status",message,error);stopVoice();
}
async function api(path,body){
  const options={credentials:"same-origin",cache:"no-store"};
  if(body!==undefined){options.method="POST";options.headers={"Content-Type":"application/json"};options.body=JSON.stringify(body);}
  const resp=await fetch("/api/"+path,options);
  let data;try{data=await resp.json();}catch{throw new Error("Backend unavailable. Deploy this repository through Cloudflare Workers with the included Wrangler configuration.");}
  if(!resp.ok){
    if(resp.status===401&&path!=="login")setLogin("Please sign in again.");
    throw new Error(data.error||"Request failed ("+resp.status+").");
  }
  return data;
}
function updateControls(){
  const queued=imageBusy||state.imagePending,horde=state.imageProvider==="horde";
  $("horde-options").hidden=!horde;
  $("horde-consent").disabled=queued;
  $("horde-mature").disabled=queued||!$("horde-consent").checked;
  $("generate").textContent=state.imagePending&&!imageBusy?"Check queued scene":"Generate scene";
  $("generate").disabled=imageBusy||referenceBusy||settingsBusy||(!state.imagePending&&(!state.reference||!state.imageConfigured||(horde&&!$("horde-consent").checked)));
  $("cancel-image").hidden=!state.imagePending;
  $("reset-look").hidden=state.imagePending;
  $("reset-look").disabled=queued||referenceBusy||settingsBusy||!state.reference;
  $("send").disabled=chatBusy||settingsBusy||!state.aiConfigured;
  $("message").disabled=chatBusy;
  $("image-working").hidden=!imageBusy;$("typing").hidden=!chatBusy;
  $("reference-file").disabled=referenceBusy||queued||settingsBusy;
  $("save-settings").disabled=settingsBusy||chatBusy;
  $("clear-history").disabled=settingsBusy||chatBusy||queued||referenceBusy;
  if(state.usage){$("image-count").textContent=state.usage.image.used+" images today";$("chat-count").textContent=state.usage.chat.used+" / "+state.usage.chat.limit+" messages today"+(state.usage.chat.used>=state.usage.chat.limit?" · Resets at 00:00 UTC":"");}
  else {$("image-count").textContent="";$("chat-count").textContent="";}
  $("read-aloud").disabled=!synth||!state.messages.some(m=>m.role==="assistant");
}
function loadAvatar(src,label){
  const version=++avatarVersion,avatar=$("avatar");
  $("image-state").textContent=label;
  if(!src){avatar.hidden=true;avatar.classList.remove("visible");avatar.removeAttribute("src");$("avatar-placeholder").hidden=false;return;}
  const wasVisible=!avatar.hidden&&avatar.classList.contains("visible");avatar.classList.remove("visible");
  const next=new Image();
  next.onload=()=>{
    if(version!==avatarVersion)return;
    if(wasVisible) setTimeout(show,230);else show();
    function show(){if(version!==avatarVersion)return;avatar.src=src;avatar.hidden=false;$("avatar-placeholder").hidden=true;requestAnimationFrame(()=>{if(version===avatarVersion)avatar.classList.add("visible");});}
  };
  next.onerror=()=>{if(version!==avatarVersion)return;avatar.hidden=true;$("avatar-placeholder").hidden=false;note("image-note","The saved image could not be displayed. Upload a new reference.",true);};
  next.src=src;
}
function refreshAppearance(){loadAvatar(state.image||state.reference,state.image?"Current scene":"Reference portrait");$("reference-image").hidden=!state.reference;if(state.reference)$("reference-image").src=state.reference;else $("reference-image").removeAttribute("src");}
function scrollChat(){$("messages").scrollTop=$("messages").scrollHeight;}
function renderMessages(){
  const box=$("messages");box.replaceChildren();
  if(!state.messages.length){
    const empty=document.createElement("div");empty.className="empty-chat";
    const heading=document.createElement("strong");heading.textContent="Start a conversation";
    const desc=document.createElement("span");desc.textContent="Say hello, or describe a new look. Ani can remember your preferences.";
    empty.append(heading,desc);box.append(empty);return;
  }
  for (const message of state.messages){
    const row=document.createElement("div");row.className="message-row"+(message.role==="user"?" user":"");
    const label=document.createElement("span");label.className="message-label";label.textContent=message.role==="user"?"You":"Ani";
    const bubble=document.createElement("div");bubble.className="bubble";bubble.textContent=message.content;row.append(label,bubble);box.append(row);
  }scrollChat();
}
function syncSettings(){$("memory").value=state.memory;$("personality").value=state.personality;}
async function enterApp(){
  const data=await api("bootstrap");
  authenticated=true;sessionEpoch++;state={...state,...data};
  $("login-view").hidden=true;$("app-view").hidden=false;$("password").value="";
  $("connection").lastChild.textContent=state.aiConfigured?"Connected":"AI setup required";
  $("scene-prompt").value=state.scene;refreshAppearance();renderMessages();syncSettings();updateControls();
  note("reference-note",state.reference?"Reference saved.":"");
  note("image-note",state.reference?"":"Upload a reference image in Settings to enable scene generation.");
  note("chat-note",state.aiConfigured?"":"Cloudflare setup: add the Workers AI binding named AI and redeploy.",!state.aiConfigured);
  if(state.imagePending)void resumeScene();
}
async function boot(){
  try{const session=await api("session");if(session.authenticated)await enterApp();else setLogin("");}
  catch(e){setLogin(e.message,true);}
}
$("login-form").addEventListener("submit",async event=>{
  event.preventDefault();$("login-button").disabled=true;note("login-status","Signing in…");
  try{await api("login",{password:$("password").value});await enterApp();}
  catch(e){note("login-status",e.message,true);}finally{$("login-button").disabled=false;}
});
$("logout").addEventListener("click",async()=>{
  try{await api("logout",{});setLogin("Signed out.");}
  catch(e){if(authenticated)note("chat-note",e.message,true);}
});
function openSettings(){syncSettings();$("settings-dialog").showModal();}
$("open-settings").addEventListener("click",openSettings);$("choose-reference").addEventListener("click",openSettings);
$("close-settings").addEventListener("click",()=>$("settings-dialog").close());
function imageAsReference(file){
  return new Promise((resolve,reject)=>{
    if(!file.type.startsWith("image/"))return reject(new Error("Choose a valid image file."));
    if(file.size>25*1024*1024)return reject(new Error("Choose an image smaller than 25 MB."));
    const url=URL.createObjectURL(file),img=new Image();
    img.onload=()=>{
      try{
        const ratio=Math.min(1,500/Math.max(img.naturalWidth,img.naturalHeight));
        const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
        const ctx=canvas.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL("image/jpeg",.88);URL.revokeObjectURL(url);resolve(data);
      }catch{URL.revokeObjectURL(url);reject(new Error("Couldn't prepare the reference image."));}
    };
    img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Couldn't open the image. Try a JPEG or PNG."));};img.src=url;
  });
}
$("reference-file").addEventListener("change",async event=>{
  const file=event.target.files[0];event.target.value="";if(!file||!authenticated||referenceBusy||imageBusy||state.imagePending)return;
  if(state.reference&&!confirm("Replace Ani’s permanent reference image? This will also reset the current scene."))return;
  referenceBusy=true;const epoch=sessionEpoch;updateControls();note("reference-note","Saving reference portrait…");
  try{
    const image=await imageAsReference(file);if(epoch!==sessionEpoch)return;
    const result=await api("reference",{image});if(epoch!==sessionEpoch)return;
    state.reference=result.reference;state.image="";state.scene="";$("scene-prompt").value="";refreshAppearance();
    $("horde-consent").checked=false;$("horde-mature").checked=false;pref("horde_consent",false);pref("horde_mature",false);
    note("reference-note","Permanent reference saved.");note("image-note","Ready to generate a new scene.");
  }catch(e){if(epoch===sessionEpoch)note("reference-note",e.message,true);}finally{if(epoch===sessionEpoch){referenceBusy=false;updateControls();}}
});
async function runScene(start){
  if(!authenticated||imageBusy||settingsBusy||referenceBusy)return;
  imageBusy=true;const epoch=sessionEpoch,run=++imageRun;updateControls();note("image-note","Preparing your scene…");
  const active=()=>epoch===sessionEpoch&&run===imageRun;
  try{
    let result=await start();if(!active())return;
    while(result.pending){
      state.imagePending=true;if(result.usage)state.usage=result.usage;updateControls();
      const position=result.position>0?` Queue position: ${result.position}.`:"";
      const wait=result.wait>0?` Estimated wait: ${result.wait}s.`:"";
      note("image-note",(result.message||"Queued with AI Horde…")+position+wait);
      await new Promise(resolve=>setTimeout(resolve,5000));if(!active())return;
      result=await api("image-status",{});if(!active())return;
    }
    state.imagePending=false;
    state.image=result.image;state.scene=result.scene;state.usage=result.usage;
    $("scene-prompt").value=result.scene;refreshAppearance();
    note("image-note",result.saved?"New scene created. Reference unchanged.":"New scene created. It was too large to persist; it will be lost when you reload.");
  }catch(e){if(active()){note("image-note",e.message,true);await refreshUsage(epoch,run);}}finally{if(active()){imageBusy=false;updateControls();}}
}
async function resumeScene(){return runScene(()=>api("image-status",{}));}
async function generateScene(prompt){
  if(!authenticated||imageBusy||settingsBusy||referenceBusy)return;
  if(state.imagePending)return resumeScene();
  if(!state.reference){note("image-note","Upload a permanent reference image first.",true);return;}
  prompt=prompt.trim();if(!prompt){note("image-note","Describe the scene you want.",true);return;}
  if(!state.imageConfigured){note("image-note","The selected image backend is not configured.",true);return;}
  if(state.imageProvider==="horde"&&!$("horde-consent").checked){note("image-note","Confirm the AI Horde reference and privacy acknowledgement before generating.",true);return;}
  return runScene(()=>api("image",{prompt,hordeConsent:$("horde-consent").checked,mature:$("horde-mature").checked}));
}
async function refreshUsage(epoch,run=imageRun){
  try{const data=await api("bootstrap");if(epoch===sessionEpoch&&run===imageRun){state.usage=data.usage;state.imagePending=data.imagePending;}}catch{}
}
$("scene-form").addEventListener("submit",e=>{e.preventDefault();generateScene($("scene-prompt").value);});
$("cancel-image").addEventListener("click",async()=>{
  if(!authenticated||!state.imagePending)return;
  const epoch=sessionEpoch,run=++imageRun;imageBusy=true;updateControls();$("cancel-image").disabled=true;
  try{const result=await api("image-cancel",{});if(epoch!==sessionEpoch||run!==imageRun)return;state.imagePending=false;note("image-note",result.remoteCancelled?"Queued scene cancelled.":"Stopped waiting. AI Horde may still finish the submitted job.");}
  catch(e){if(epoch===sessionEpoch&&run===imageRun){note("image-note",e.message,true);await refreshUsage(epoch,run);}}
  finally{$("cancel-image").disabled=false;if(epoch===sessionEpoch&&run===imageRun){imageBusy=false;updateControls();}}
});
$("reset-look").addEventListener("click",async()=>{
  if(!state.reference||imageBusy||state.imagePending||referenceBusy)return;
  imageBusy=true;const epoch=sessionEpoch;updateControls();
  try{await api("reset-scene",{});if(epoch!==sessionEpoch)return;state.scene="";state.image="";$("scene-prompt").value="";refreshAppearance();note("image-note","Returned to the permanent reference.");}catch(e){if(epoch===sessionEpoch)note("image-note",e.message,true);}finally{if(epoch===sessionEpoch){imageBusy=false;updateControls();}}
});
$("chat-form").addEventListener("submit",async event=>{
  event.preventDefault();if(chatBusy||!authenticated||settingsBusy)return;
  const text=$("message").value.trim();if(!text)return;
  chatBusy=true;const epoch=sessionEpoch;const optimistic={role:"user",content:text};state.messages.push(optimistic);
  $("message").value="";renderMessages();updateControls();note("chat-note","");
  try{
    const data=await api("chat",{message:text});if(epoch!==sessionEpoch)return;
    state.messages.push({role:"assistant",content:data.reply});state.messages=state.messages.slice(-80);
    state.memory=data.memory;state.usage=data.usage;renderMessages();updateControls();
    if(!$("settings-dialog").open)$("memory").value=state.memory;
    if($("auto-voice").checked)speak(data.reply);
    if(data.scene){
      $("scene-prompt").value=data.scene;
      if($("auto-scene").checked&&state.reference&&!imageBusy&&!state.imagePending)void generateScene(data.scene);
      else note("chat-note",state.reference?"Scene prepared. Select Generate scene when ready.":"Upload a reference portrait to generate the requested scene.");
    }
  }catch(e){
    if(epoch===sessionEpoch){state.messages=state.messages.filter(m=>m!==optimistic);$("message").value=text;renderMessages();note("chat-note",e.message,true);await refreshUsage(epoch);}
  }finally{if(epoch===sessionEpoch){chatBusy=false;updateControls();$("message").focus();}}
});
$("message").addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.isComposing){event.preventDefault();$("chat-form").requestSubmit();}});
$("save-settings").addEventListener("click",async()=>{
  if(chatBusy||settingsBusy)return;
  settingsBusy=true;const epoch=sessionEpoch;updateControls();note("settings-note","Saving…");
  try{const data=await api("settings",{memory:$("memory").value,personality:$("personality").value});if(epoch!==sessionEpoch)return;state.memory=data.memory;state.personality=data.personality;syncSettings();note("settings-note","Saved.");}
  catch(e){if(epoch===sessionEpoch)note("settings-note",e.message,true);}finally{if(epoch===sessionEpoch){settingsBusy=false;updateControls();}}
});
$("clear-history").addEventListener("click",async()=>{
  if(chatBusy||imageBusy||state.imagePending||referenceBusy||settingsBusy||!confirm("Permanently clear all chats, saved memory, and the generated scene?"))return;
  settingsBusy=true;const epoch=sessionEpoch;updateControls();
  try{await api("clear",{confirm:"CLEAR"});if(epoch!==sessionEpoch)return;state.messages=[];state.memory="";state.scene="";state.image="";$("scene-prompt").value="";syncSettings();renderMessages();refreshAppearance();note("settings-note","Conversation history and memory cleared.");note("image-note","Original reference restored.");}
  catch(e){if(epoch===sessionEpoch)note("settings-note",e.message,true);}finally{if(epoch===sessionEpoch){settingsBusy=false;updateControls();}}
});
function loadVoices(){
  if(!synth)return;
  voices=synth.getVoices();const select=$("voice-select"),saved=pref("voice")||select.value;
  select.replaceChildren(new Option("System default",""));
  for(const voice of voices)select.add(new Option(voice.name+" ("+voice.lang+")",voice.voiceURI));
  if(voices.some(v=>v.voiceURI===saved))select.value=saved;
}
function stopVoice(){if(synth)synth.cancel();$("stage").classList.remove("speaking");lastUtterance=null;}
function speak(text){
  if(!synth||typeof SpeechSynthesisUtterance==="undefined"){note("chat-note","Voice playback isn't supported in this browser.",true);return;}
  if(!text)return;stopVoice();const utterance=new SpeechSynthesisUtterance(text);
  utterance.rate=Number($("rate").value);utterance.pitch=Number($("pitch").value);utterance.voice=voices.find(v=>v.voiceURI===$("voice-select").value)||null;
  utterance.onstart=()=>{$("stage").classList.add("speaking");};
  utterance.onend=()=>{if(lastUtterance===utterance)stopVoice();};
  utterance.onerror=event=>{if(lastUtterance===utterance){stopVoice();if(!["interrupted","canceled"].includes(event.error))note("chat-note","Voice playback was interrupted. Tap Read aloud to try again.",true);}};
  lastUtterance=utterance;synth.speak(utterance);
}
$("read-aloud").addEventListener("click",()=>speak(state.messages.filter(m=>m.role==="assistant").at(-1)?.content));
$("test-voice").addEventListener("click",()=>speak("Hi, I'm Ani. It's good to talk with you."));$("stop-voice").addEventListener("click",stopVoice);
$("voice-select").addEventListener("change",()=>pref("voice",$("voice-select").value));
for(const key of ["rate","pitch"]){const value=pref(key);if(value!==null)$(key).value=value;$(key+"-label").textContent=Number($(key).value).toFixed(1);$(key).addEventListener("input",()=>{pref(key,$(key).value);$(key+"-label").textContent=Number($(key).value).toFixed(1);});}
for(const [id,key,def] of [["auto-voice","auto_voice",false],["auto-scene","auto_scene",true]]){
  const stored=pref(key);$(id).checked=stored===null?def:stored==="true";$(id).addEventListener("change",()=>pref(key,$(id).checked));
}
$("horde-consent").checked=pref("horde_consent")==="true";
$("horde-mature").checked=$("horde-consent").checked&&pref("horde_mature")==="true";
$("horde-consent").addEventListener("change",()=>{pref("horde_consent",$("horde-consent").checked);if(!$("horde-consent").checked){$("horde-mature").checked=false;pref("horde_mature",false);}updateControls();});
$("horde-mature").addEventListener("change",()=>pref("horde_mature",$("horde-mature").checked));
if(synth){loadVoices();synth.addEventListener?.("voiceschanged",loadVoices);}else{$("auto-voice").checked=false;$("auto-voice").disabled=true;$("test-voice").disabled=true;$("stop-voice").disabled=true;}
window.addEventListener("pagehide",stopVoice);
boot();
