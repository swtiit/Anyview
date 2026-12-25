import { preludeOffset, prelude } from "../../../shared/prelude.js";
import { lang } from "./i18n";

// The preview runs from `srcdoc`, where links are resolved against the app's own address: "#menu" would load the app
// inside the frame. Such links move within the page here, as they do on the shared link. The frame also swallows
// dragged files, so it tells the app one has arrived and the app covers it with the drop target.
const SCRIPT = String.raw`(()=>{document.currentScript.remove();
addEventListener("click",(e)=>{const a=e.composedPath().find((n)=>n.localName==="a"&&n.hasAttribute("href"));
if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||/^_blank$/i.test(a.target))return;
const to=a.getAttribute("href").trim();
if(to[0]==="#"){e.preventDefault();location.hash=to;if(to==="#")scrollTo(0,0)}
else if(!/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(to)&&!document.querySelector("base[href]"))e.preventDefault()});
addEventListener("dragenter",(e)=>{if([...e.dataTransfer?.types??[]].includes("Files"))parent.postMessage({anyviewDrag:1},"*")},true)})()`;

export function previewDoc(html: string) {
  const at = preludeOffset(html.slice(0, 16384));
  return `${html.slice(0, at)}${prelude()}<script>window.anyviewLang="${lang}";${SCRIPT}</script>${html.slice(at)}`;
}
