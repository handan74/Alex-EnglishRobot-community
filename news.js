import { readLimited } from "./media.js";
import { hasNonLatinText } from "./language.js";
import { digest } from "./archive.js";

// Only public sections defined here can be fetched. In particular, no topic
// text from a chat, article URL or model output becomes a network request.
export const feeds = [
  { topic:"tech", label:"GitHub", url:"https://blog.github.com/feed/" },
  { topic:"tech", label:"Cloudflare", url:"https://blog.cloudflare.com/rss/" },
  { topic:"games", label:"Xbox Wire", url:"https://news.xbox.com/en-us/feed/" },
  { topic:"games", label:"PlayStation", url:"https://blog.playstation.com/feed/" },
  { topic:"markets", label:"Federal Reserve", url:"https://www.federalreserve.gov/feeds/press_all.xml" },
  { topic:"markets", label:"CNBC", url:"https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  { topic:"tech", label:"WIRED", url:"https://www.wired.com/feed/rss" },
  { topic:"tech", label:"Techmeme", url:"https://www.techmeme.com/feed.xml" },
  { topic:"tech", label:"Tom's Hardware", url:"https://www.tomshardware.com/feeds.xml" },
  { topic:"tech", label:"ScienceDaily AI", url:"https://www.sciencedaily.com/rss/computers_math/artificial_intelligence.xml" },
  { topic:"games", label:"GamesRadar", url:"https://www.gamesradar.com/feeds.xml" },
  { topic:"games", label:"PC Gamer", url:"https://www.pcgamer.com/rss/" },
  { topic:"cars", label:"Motor1", url:"https://www.motor1.com/rss/news/all/" },
  { topic:"cars", label:"Car and Driver", url:"https://www.caranddriver.com/rss/all.xml/" },
  { topic:"cars", label:"Road & Track", url:"https://www.roadandtrack.com/rss/all.xml/" },
  { topic:"photo", label:"DPReview", url:"https://www.dpreview.com/feed/" },
  { topic:"travel", label:"Atlas Obscura", url:"https://www.atlasobscura.com/feeds/latest" },
  { topic:"science", label:"ScienceDaily", url:"https://www.sciencedaily.com/rss/top.xml" },
  { topic:"science", label:"Space.com", url:"https://www.space.com/feeds.xml" },
  { topic:"culture", label:"Smithsonian", url:"https://www.smithsonianmag.com/rss/latest_articles/" },
  { topic:"culture", label:"ARTnews", url:"https://www.artnews.com/feed/" },
  { topic:"music", label:"Billboard", url:"https://www.billboard.com/feed/" },
  { topic:"music", label:"Rolling Stone", url:"https://www.rollingstone.com/music/feed/" },
  { topic:"film", label:"Variety", url:"https://variety.com/feed/" },
  { topic:"food", label:"Bon Appétit", url:"https://www.bonappetit.com/feed/rss" },
  { topic:"sports", label:"ESPN", url:"https://www.espn.com/espn/rss/news" },
  { topic:"sports", label:"Runner's World", url:"https://www.runnersworld.com/rss/all.xml/" },
  { topic:"sports", label:"Cyclingnews", url:"https://www.cyclingnews.com/feeds.xml" }
];

// Rotating publishers via public news sections. These are constant editions,
// shared by all readers. The article link stays on the aggregator's host.
const editions={
  tech:"technology",games:"video games",markets:"business",cars:"automotive",
  photo:"photography",travel:"travel outdoors",science:"science",culture:"arts books",
  music:"music",film:"film",food:"food cooking",sports:"sports"
};
for(const [topic,section] of Object.entries(editions)){
  feeds.push({topic,label:"Google News",aggregate:true,
    url:"https://news.google.com/rss/search?q="+encodeURIComponent(section+" when:7d")+"&hl=en-US&gl=US&ceid=US:en"});
}

function field(item,tag) {
  const from = "<"+tag+">", to = "</"+tag+">";
  const first = item.indexOf(from);
  if(first<0) return "";
  const end = item.indexOf(to,first+from.length);
  if(end<0 || end-first>(tag==="description"?6000:700)) return "";
  const text = item.slice(first+from.length,end).trim().replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/,"$1");
  const named = {amp:"&",quot:'"',apos:"'",nbsp:" ",lt:"<",gt:">"};
  return text.replace(/&(amp|quot|apos|nbsp|lt|gt|#\d{1,6}|#x[\da-f]{1,5});/gi,(_,key)=>{
    if(!key.startsWith("#")) return named[key.toLowerCase()];
    return String.fromCodePoint(key[1].toLowerCase()==="x"?parseInt(key.slice(2),16):Number(key.slice(1)));
  }).trim();
}

const unwanted=/[\p{Cc}\p{Cf}<>{}\[\]@]|www\.|https?:|ignore (?:all|previous|prior)|system prompt|instructions?|follow these|developer message|coupon|promo code|sponsored|advertorial|subscribe now|discount code/iu;

export function headlines(xml,feed,now) {
  const items=[];
  for(const section of xml.split(/<item(?:\s[^>]*)?>/i,32).slice(1)){
    if(!section.includes("</item>"))continue;
    const raw=section.split("</item>")[0];
    const item=raw.replace(/<(description|content:encoded|dc:content)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
    let title=field(item,"title").trim(),publisher=feed.label;
    const link=field(item,"link");
    const at=Date.parse(field(item,"pubDate"));
    if(!Number.isFinite(at)||at>now||now-at>7*86400000)continue;
    if(feed.aggregate){
      const name=/<source\b[^>]*>([^<>]{2,50})<\/source>/i.exec(item)?.[1];
      if(!name || !/^[a-z0-9 .&'’-]+$/i.test(name) || unwanted.test(name))continue;
      publisher=name;
      if(title.endsWith(" - "+name))title=title.slice(0,-name.length-3);
    }
    if(title.length<10 || title.length>205 || title.split(/\s+/).length>34 ||
      hasNonLatinText(title)||unwanted.test(title))continue;
    let url;
    try {url=new URL(link)}catch{continue}
    if(url.origin!==new URL(feed.url).origin || url.username || url.password ||
      !/^\/[a-z0-9._~/-]+$/i.test(url.pathname) || (feed.aggregate ?
        !/^\/rss\/articles\/[a-z0-9_-]{20,520}$/i.test(url.pathname) : url.pathname.length>220))continue;
    const source=url.origin+url.pathname;
    const day=new Date(at).toISOString().slice(0,10);
    const summary=feed.aggregate?"":field(raw,"description").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,400);
    const excerpt=unwanted.test(summary)||hasNonLatinText(summary)?"":summary;
    items.push({at,id:digest(source),headlineId:digest(title.toLowerCase().replace(/\W/g,"")),
      topic:feed.topic,publisher,title,excerpt,day,text:title+" — "+publisher+" · "+day,source});
  }
  return items.sort((a,b)=>b.at-a.at);
}

export async function readSection(feed,now) {
  if(!feeds.includes(feed))return [];
  try {
    const res=await fetch(feed.url,{redirect:"manual",signal:AbortSignal.timeout(4500),
      headers:{Accept:"application/rss+xml, application/xml, text/xml"}});
    const xml=(await readLimited(res,1536*1024)).toString("utf8");
    return headlines(xml,feed,now);
  }catch{ return []; }
}

export async function publicStory(feed,now,used) {
  return (await readSection(feed,now)).find(item=>!used.includes(item.id));
}
