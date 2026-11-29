import { createContext, useContext, useState } from 'react';
import { Film, Image as ImageIcon } from 'lucide-react';
import type { MediaPlaceholder } from '../types/care';
export const MediaContext=createContext<Record<string,MediaPlaceholder>>({});
function MediaItem({item}:{item:MediaPlaceholder}) {
 const [playing,setPlaying]=useState(false);
 return <div className="media-ready-box"><div className="media-ready-title">{item.title}</div>{item.kind==='image'?<img src={item.url} alt={item.title} loading="lazy" decoding="async"/>:playing?<video src={item.url} poster={item.posterUrl} controls playsInline preload="metadata" onError={e=>{e.currentTarget.setAttribute('aria-label','视频加载失败，请刷新重试')}}>{item.subtitleUrl&&<track kind="subtitles" src={item.subtitleUrl} srcLang="zh" label="中文操作要点" default/>}浏览器不支持视频播放</video>:<button className="video-launch" type="button" onClick={()=>setPlaying(true)} aria-label={`加载视频 ${item.title}`}>{item.posterUrl&&<img src={item.posterUrl} alt="" loading="lazy"/>}<span>▶ 点击加载视频</span></button>}{item.kind==='video'&&<small>保留实拍原声 · 中文字幕为操作要点 · 最新书面要求优先</small>}</div>;
}
export function MediaSlot({mediaIds}:{mediaIds:string[]}) {
 const registry=useContext(MediaContext);if(!mediaIds.length)return null;
 return <details className="media-slot-group"><summary className="media-slot-heading">操作视频与实景参考（{mediaIds.length}项，点击展开）</summary><div className="media-slot-list">{mediaIds.map(id=>{const item=registry[id];if(!item)return null;return item.status==='ready'&&item.url?<MediaItem key={id+item.url} item={item}/>:<div key={id} className="media-placeholder"><div className="media-placeholder-icon">{item.kind==='video'?<Film size={16}/>:<ImageIcon size={16}/>}</div><div className="media-placeholder-info"><strong>{item.title}</strong><div>{item.note||item.sourceHint}</div></div><span className="media-placeholder-tag">待补充</span></div>})}</div></details>;
}
