import { useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { gateError, modeLabel } from '../domain';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Lock,
  Radio,
  ShieldAlert,
  Sparkles
} from 'lucide-react';
import { generateWechatFeedback } from '../services/feedbackService';
import { CareTask, VisitProgress, VisitScheduleItem } from '../types/care';
import { MediaSlot } from './MediaSlot';

interface TodayViewProps {
  visit: VisitScheduleItem;
  nextVisit?: VisitScheduleItem;
  temporaryNotice: string;
  tasks: CareTask[];
  progress: VisitProgress;
  onToggleTask: (taskId: string) => void;
  onUpdateProgress: (updater: (prev: VisitProgress) => VisitProgress) => void;
  onOpenCalendar: () => void;
  saveStatus: string;
  renderTaskExtras: (task:CareTask)=>ReactNode;
  submission:ReactNode;
}

const PHASE_LABELS: Record<CareTask['phase'], string> = {
  entry: '1. 进门防护与异常排泄巡检',
  pets: '2. 咖喱与泡芙状态确认',
  devices: '3. 核心智能设备操作',
  cleaning: '4. 居家滚毛与吸尘器清洁',
  exit: '5. 离开前安全检查（重中之重）'
};

const QUICK_ISSUE_TAGS = [
  '发现吐毛球/异常排泄（已湿擦+干擦）',
  '猫砂或猫粮余量偏低',
  '设备指示灯/屏幕异常报警',
  '云鲸需主人远程重试'
];

export function TodayView({
  visit,
  nextVisit,
  temporaryNotice,
  tasks,
  progress,
  onToggleTask,
  onUpdateProgress,
  onOpenCalendar, saveStatus, renderTaskExtras, submission
}: TodayViewProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'task-petkit-litter': true,
    'task-narwal-j1': true
  });
  const [blockingMsg, setBlockingMsg] = useState<string | null>(null);
  const [issueInput, setIssueInput] = useState('');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(()=>{const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')setFeedbackOpen(false);};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[]);

  const doneSet = new Set(progress.completedTaskIds);
  const doneCount = tasks.filter((t) => doneSet.has(t.id)).length;
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  // 若本次计划补砂或用户手动勾选了“本次补充了猫砂”，则必须双击 OK 确认
  const needsDoubleOk = visit.maintenanceFlags.refillLitterPlanned || progress.litterRefilledThisVisit;

  const handleCheckTask = (task: CareTask) => {
    const isCurrentlyDone = doneSet.has(task.id);
    if (!isCurrentlyDone) {
      const problem=gateError(task,visit,progress);
      if(problem){setExpandedIds(prev=>({...prev,[task.id]:true}));setBlockingMsg(problem);return;}
    }
    setBlockingMsg(null);
    onToggleTask(task.id);
  };

  const toggleExpand = (taskId: string) => {
    setExpandedIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const addIssue = (tag: string, customNote?: string) => {
    onUpdateProgress((prev) => ({
      ...prev,
      issues: [
        ...prev.issues,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tag,
          note: customNote || '',
          createdAt: new Date().toISOString()
        }
      ]
    }));
  };

  const feedbackText = generateWechatFeedback(visit, tasks, progress);

  const handleCopyFeedback = async () => {
    try {
      await navigator.clipboard.writeText(feedbackText);
    } catch {
      setBlockingMsg('无法自动复制，请在文本框中手动选择复制。');return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const phases: CareTask['phase'][] = ['entry', 'pets', 'devices', 'cleaning', 'exit'];

  return (
    <div className="view-stack">
      {/* 1. 今日概要 & 下一次上门提醒 */}
      <section className="summary-strip">
        <div className="summary-top">
          <div>
            <div className="summary-kicker">
              {visit.kind==='check'?'临时检查':`第 ${visit.visitNumber} 次上门`} · {visit.date}（{visit.weekday}）
            </div>
            <div className="summary-window">{visit.recommendedWindow}</div>
          </div>
          <button type="button" className="link-btn" onClick={onOpenCalendar}>
            <CalendarClock size={14} /> 切换日期
          </button>
        </div>

        <div className="tag-row">
          <span className={`tag ${visit.cleanMode === 'A_LOCAL_MOP' ? 'tag-amber' : 'tag-sage'}`}>
            {modeLabel(visit.cleanMode)}
          </span>
          {visit.maintenanceFlags.washFountain && <span className="tag tag-amber">本次：清洗饮水机</span>}
          {visit.maintenanceFlags.refillLitterPlanned && <span className="tag tag-danger">需补/换猫砂</span>}
          {visit.maintenanceFlags.replaceFilter && <span className="tag tag-amber">本次：更换滤芯</span>}
        </div>

        <div className="progress-row">
          <span>本次任务进度</span>
          <span className="tabular-nums">
            {doneCount} / {tasks.length}（{pct}%）
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        {nextVisit && (
          <div className="next-visit-note">
            <span>下一次预计上门：</span>
            <strong>
              {nextVisit.date}（{nextVisit.weekday}）
            </strong>
            <span>
              · {modeLabel(nextVisit.cleanMode)}
              {nextVisit.maintenanceFlags.washFountain ? ' + 洗饮水机' : ''}
            </span>
          </div>
        )}
      </section>

      {/* 2. 临时通知展示 */}
      {temporaryNotice.trim() && (
        <section className="notice-bar" aria-label="临时通知">
          <Bell size={16} className="notice-icon" />
          <div>
            <div className="notice-label">临时通知</div>
            <div className="notice-text">{temporaryNotice}</div>
          </div>
        </section>
      )}

      {/* 3. 最高优先级常驻红框警示 */}
      <section className="critical-alert-box" role="alert">
        <div className="critical-alert-head">
          <AlertTriangle size={18} />
          <span>最高优先级操作警示：补充猫砂后必须双击 OK 按键！</span>
        </div>
        <p className="critical-alert-body">
          只要往小佩猫砂盆内倒入了猫砂，<strong>必须连续按两下物理 OK 键</strong>并确认屏幕显示「正在平整」及正常复位。仅换底部垃圾袋无需双击。
        </p>
      </section>

      {/* 4. 主人远程配合事项 */}
      <section className="remote-box">
        <div className="remote-head">
          <Radio size={15} />
          <span>主人远程配合事项</span>
        </div>
        <ul className="remote-list">
          <li>A类先局部扫地，归位后换拖地模块；B类换回扫地模块全屋扫地。远程请求保存在消息中心，未配置手机推送时请另行联系主人。</li>
          {visit.maintenanceFlags.washFountain && (
            <li>本次需清洗饮水机，清洗后请拍照/发视频确认水量与底部干燥。</li>
          )}
          {visit.customNotes && <li>{visit.customNotes}</li>}
        </ul>
      </section>

      {blockingMsg && (
        <div className="blocking-toast" role="alert">
          <ShieldAlert size={16} />
          <span>{blockingMsg}</span>
        </div>
      )}

      {/* 5. 动线任务清单 */}
      {phases.map((phase) => {
        const phaseTasks = tasks.filter((t) => t.phase === phase);
        if (!phaseTasks.length) return null;
        return (
          <section key={phase} className="phase-section">
            <h2 className="phase-heading">{PHASE_LABELS[phase]}</h2>
            <div className="task-list">
              {phaseTasks.map((task) => {
                const isDone = doneSet.has(task.id);
                const isExpanded = !!expandedIds[task.id];
                return (
                  <article
                    key={task.id}
                    className={`task-item ${isDone ? 'is-done' : ''} ${
                      task.badgeKind === 'critical' ? 'is-critical' : ''
                    }`}
                  >
                    <div className="task-item-header">
                      <button
                        type="button"
                        className={`task-check ${isDone ? 'checked' : ''}`}
                        onClick={() => handleCheckTask(task)}
                        aria-label={`完成 ${task.title}`}
                        aria-pressed={isDone}
                      >
                        {isDone && <Check size={18} strokeWidth={3} />}
                      </button>

                      <div className="task-header-main" onClick={() => toggleExpand(task.id)}>
                        <div className="task-meta-row">
                          <span className={`tag tag-${task.badgeKind}`}>{task.badgeText}</span>
                          {task.requiresOwnerRemote && <span className="tag tag-outline">需主人配合</span>}
                        </div>
                        <h3 className="task-item-title">{task.title}</h3>
                        <p className="task-item-summary">{task.summary}</p>
                      </div>

                      <button
                        type="button"
                        className="task-expand-btn"
                        onClick={() => toggleExpand(task.id)}
                        aria-label={isExpanded ? `收起 ${task.title}` : `展开 ${task.title}`}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="task-item-body">
                        <ol className="step-ol">
                          {task.steps.map((s, idx) => (
                            <li key={s.id} className="step-li">
                              <span className="step-index">{idx + 1}</span>
                              <div className="step-content">
                                <div>{s.text}</div>
                                {s.warning && <div className="step-warning">⚠️ {s.warning}</div>}
                              </div>
                            </li>
                          ))}
                        </ol>

                        {/* 条件式强制卡点 1：补充猫砂双击 OK */}
                        {task.safetyGate === 'litter_double_ok' && (
                          <div className="safety-gate-panel gate-danger">
                            <label className="gate-checkbox-row">
                              <input
                                type="checkbox"
                                checked={needsDoubleOk}
                                disabled={visit.maintenanceFlags.refillLitterPlanned}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  onUpdateProgress((prev) => ({
                                    ...prev,
                                    litterRefilledThisVisit: checked,
                                    doubleOkConfirmed: checked ? prev.doubleOkConfirmed : false,
                                    completedTaskIds: checked
                                      ? prev.completedTaskIds.filter((id) => id !== task.id)
                                      : prev.completedTaskIds
                                  }));
                                }}
                              />
                              <span>
                                本次补充了猫砂
                                {visit.maintenanceFlags.refillLitterPlanned ? '（本日历场次已计划补砂）' : '（如实际倒了砂请勾选）'}
                              </span>
                            </label>

                            {needsDoubleOk && (
                              <div className="gate-sub-confirm">
                                <div className="gate-sub-text">
                                  ⚠️ 条件强制确认：未确认双击 OK 键前，系统禁止将猫砂盆任务标记为完成。
                                </div>
                                <button
                                  type="button"
                                  className={`gate-confirm-btn ${progress.doubleOkConfirmed ? 'confirmed' : ''}`}
                                  onClick={() => {
                                    setBlockingMsg(null);
                                    onUpdateProgress((prev) => ({
                                      ...prev,
                                      doubleOkConfirmed: !prev.doubleOkConfirmed
                                    }));
                                  }}
                                >
                                  {progress.doubleOkConfirmed ? '✓ 已确认双击 OK 键（正在平整）' : '点击确认：已连续双击物理 OK 键'}
                                </button>
                                <label className="gate-checkbox-row"><input type="checkbox" checked={progress.litterResetConfirmed} onChange={e=>onUpdateProgress(prev=>({...prev,litterResetConfirmed:e.target.checked}))}/><span>已检查设备正常复位，可正常自动清理</span></label>
                              </div>
                            )}
                          </div>
                        )}

                        {/* 强制卡点 2：云鲸启动前地面安全 */}
                        {task.safetyGate === 'narwal_floor_safe' && (
                          <div className="safety-gate-panel gate-amber">
                            <label className="gate-checkbox-row">
                              <input
                                type="checkbox"
                                checked={progress.narwalFloorConfirmed}
                                onChange={(e) => {
                                  setBlockingMsg(null);
                                  onUpdateProgress((prev) => ({
                                    ...prev,
                                    narwalFloorConfirmed: e.target.checked
                                  }));
                                }}
                              />
                              <span>已确认客厅地面无猫吐物、电线或细小玩具，可安全等待主人远程启动</span>
                            </label>
                          </div>
                        )}

                        {/* 强制卡点 3：离开前大门关锁 */}
                        {task.safetyGate === 'door_lock_check' && (
                          <div className="safety-gate-panel gate-danger">
                            <label className="gate-checkbox-row">
                              <input
                                type="checkbox"
                                checked={progress.doorLockConfirmed}
                                onChange={(e) => {
                                  setBlockingMsg(null);
                                  onUpdateProgress((prev) => ({
                                    ...prev,
                                    doorLockConfirmed: e.target.checked
                                  }));
                                }}
                              />
                              <span>
                                <Lock size={14} style={{ display: 'inline', verticalAlign: '-2px' }} />{' '}
                                强制检查：已大力关上大门并反复推拉确认完全锁死（防猫咪逃跑）
                              </span>
                            </label>
                          </div>
                        )}

                        {renderTaskExtras(task)}
                        <MediaSlot mediaIds={task.mediaIds} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* 6. 异常情况反馈 */}
      <section className="issue-section">
        <h2 className="phase-heading">异常情况快速反馈</h2>
        <div className="chip-group">
          {QUICK_ISSUE_TAGS.map((tag) => (
            <button key={tag} type="button" className="quick-chip" onClick={() => addIssue(tag)}>
              + {tag}
            </button>
          ))}
        </div>
        <div className="issue-input-row">
          <input
            type="text"
            value={issueInput}
            onChange={(e) => setIssueInput(e.target.value)}
            aria-label="异常描述"
            placeholder="补充异常描述（如：吐毛球位置、猫咪食欲等）"
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              if (!issueInput.trim()) return;
              addIssue('人工备注', issueInput.trim());
              setIssueInput('');
            }}
          >
            添加
          </button>
        </div>

        {progress.issues.length > 0 && (
          <ul className="recorded-issues">
            {progress.issues.map((item) => (
              <li key={item.id}>
                <span>
                  [{new Date(item.createdAt).toLocaleString('zh-CN',{timeZone:'Asia/Kuala_Lumpur'})}] <strong>{item.tag}</strong>
                  {item.note ? `：${item.note}` : ''}
                </span>
                <span className="tag tag-outline">{item.resolved ? "主人已处理" : "待主人查看"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 7. 底部操作栏（生成可复制反馈） */}
      {submission}
      <div className="floating-action-bar">
        <div className="floating-stat">
          <strong>
            {doneCount}/{tasks.length}
          </strong>
          <span>{saveStatus}</span>
        </div>
        <button type="button" className="btn-primary" onClick={() => setFeedbackOpen(true)}>
          <Sparkles size={16} /> 生成上门反馈
        </button>
      </div>

      {feedbackOpen && (
        <div className="modal-backdrop" onClick={() => setFeedbackOpen(false)}>
          <div className="modal-sheet" role="dialog" aria-modal="true" aria-label="上门反馈文案" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>自动生成上门反馈</h3>
              <button type="button" className="close-x" aria-label="关闭反馈" onClick={() => setFeedbackOpen(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="video-reminder-strip">
                离开前别忘了拍【饮水机流动、猫砂盆、云鲸状态】视频发微信！
              </div>
              <textarea aria-label="反馈文本" className="feedback-textarea" rows={11} readOnly value={feedbackText} />
              <div className="modal-actions">
                <button type="button" className="btn-primary full-width" onClick={handleCopyFeedback}>
                  <ClipboardCopy size={16} /> {copied ? '已复制到剪贴板！' : '一键复制发给主人'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
