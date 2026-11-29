import { useState } from 'react';
import { AlertCircle, Cat, MapPin, Utensils, Wrench } from 'lucide-react';
import type { PortalStoreState } from '../types/care';
import { MediaSlot } from './MediaSlot';

type GuideTab = 'cats' | 'devices' | 'care' | 'supplies';

export function GuideView({store}: {store:PortalStoreState}) {
  const {cats:CAT_PROFILES,guides:DEVICE_GUIDES,supplies:SUPPLY_LOCATIONS}=store;
  const [subTab, setSubTab] = useState<GuideTab>('devices');

  return (
    <div className="view-stack">
      <div className="subtab-bar" aria-label="指南分类">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'devices' ? 'active' : ''}`}
          onClick={() => setSubTab('devices')}
        >
          <Wrench size={14} /> 设备教学
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'cats' ? 'active' : ''}`}
          onClick={() => setSubTab('cats')}
        >
          <Cat size={14} /> 咖喱与泡芙
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'care' ? 'active' : ''}`}
          onClick={() => setSubTab('care')}
        >
          <Utensils size={14} /> 喂养护理
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'supplies' ? 'active' : ''}`}
          onClick={() => setSubTab('supplies')}
        >
          <MapPin size={14} /> 物品位置
        </button>
      </div>

      {subTab === 'cats' && (
        <div className="guide-stack">
          {CAT_PROFILES.map((cat) => (
            <article key={cat.id} className="guide-card">
              <div className="guide-card-head">
                <div>
                  <h3>{cat.name}</h3>
                  <div className="guide-sub">{cat.breedDesc}</div>
                </div>
                <span className={`tag ${cat.touchLevel === 'caution' ? 'tag-danger' : 'tag-sage'}`}>
                  {cat.touchLevel === 'caution' ? '摸猫禁忌' : '性格温顺'}
                </span>
              </div>
              <div className={`rule-callout ${cat.touchLevel === 'caution' ? 'callout-danger' : 'callout-sage'}`}>
                {cat.touchRule}
              </div>
              <ul className="plain-ul">
                {cat.careNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
              {cat.pendingConfirmNote && <div className="pending-note">{cat.pendingConfirmNote}</div>}
              <MediaSlot mediaIds={[cat.mediaId]} />
            </article>
          ))}
        </div>
      )}

      {subTab === 'devices' && (
        <div className="guide-stack">
          {DEVICE_GUIDES.map((dev) => (
            <article key={dev.id} className="guide-card">
              <div className="guide-card-head">
                <div>
                  <h3>{dev.name}</h3>
                  <div className="guide-sub">{dev.model}</div>
                </div>
              </div>
              <p className="guide-summary">{dev.summary}</p>
              {dev.criticalRule && (
                <div className="rule-callout callout-danger">
                  <AlertCircle size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> {dev.criticalRule}
                </div>
              )}
              {dev.sections.map((sec) => (
                <div key={sec.title} className="device-section">
                  <h4>{sec.title}</h4>
                  <ul className="plain-ul">
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  <MediaSlot mediaIds={sec.mediaIds} />
                </div>
              ))}
            </article>
          ))}
        </div>
      )}

      {subTab === 'care' && (
        <div className="guide-stack">
          <article className="guide-card">
            <h3>日常喂养与营养品</h3>
            <ul className="plain-ul">
              <li>
                <strong>主粮补充</strong>：玲珑猫自动喂食器透明粮仓少于一半时，按已确认的物资位置取粮，加至八九分满。
              </li>
              <li>
                <strong>NOW 牛磺酸胶囊（每次必做）</strong>：{store.settings.taurinePlan}
              </li>
              <li>
                <strong>饮水机逻辑</strong>：{store.settings.waterTopupRule}；<strong>每 {store.settings.waterEveryVisits} 次上门</strong>拆洗一次并擦干水箱底部；<strong>约每 {store.settings.filterDays} 天</strong>更换新滤芯。
              </li>
              <li>
                <strong>补充喂养与拍照</strong>：{store.routineTasks.find(t => t.id === 'task-feeder')?.summary || '按主人当前确认的喂养任务执行。'}
              </li>
            </ul>
          </article>

          <article className="guide-card">
            <h3>进门防护与异常排泄检查</h3>
            <ul className="plain-ul">
              <li>
                <strong>进门防护</strong>：戴口罩与一次性 TPE 手套、换专属拖鞋；消毒用品按产品标签使用，旧版全身喷洒要求待核实。
              </li>
              <li>
                <strong>高频吐毛球/排泄点</strong>：按主人已确认的实景照片检查指定位置，同时观察猫咪活动区域有无新的排泄物或呕吐物。
              </li>
              <li>
                <strong>清理两步法</strong>：先用桌面湿纸巾清理干净，再用干纸巾彻底擦干防滑。
              </li>
            </ul>
            <MediaSlot mediaIds={['img_vomit_corner']} />
          </article>
        </div>
      )}

      {subTab === 'supplies' && (
        <div className="guide-stack">
          {SUPPLY_LOCATIONS.map((loc) => (
            <article key={loc.id} className="guide-card">
              <h3>{loc.zone}</h3>
              <ul className="supply-ul">
                {loc.items.map((item) => (
                  <li key={item.name}>
                    <div className="supply-name-row">
                      <strong>{item.name}</strong>
                      {item.priorityNote && <span className="tag tag-amber">{item.priorityNote}</span>}
                    </div>
                    <div className="supply-detail">{item.detail}</div>
                  </li>
                ))}
              </ul>
              {(loc.mediaIds?.length||loc.mediaId) && <MediaSlot mediaIds={loc.mediaIds || [loc.mediaId!]} />}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
