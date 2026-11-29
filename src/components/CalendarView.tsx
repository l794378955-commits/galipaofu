import { Calendar, CheckCircle2, Droplets, Sparkles, Wind } from 'lucide-react';
import { VisitProgress, VisitScheduleItem } from '../types/care';

interface CalendarViewProps {
  visits: VisitScheduleItem[];
  activeVisitId: string;
  progressByVisit: Record<string, VisitProgress>;
  onSelectVisit: (visitId: string) => void;
}

export function CalendarView({ visits, activeVisitId, progressByVisit, onSelectVisit }: CalendarViewProps) {
  return (
    <div className="view-stack">
      <section className="section-intro">
        <h2>上门日历与排班表</h2>
        <p>暂定每3.5天上门一次，日期可由主人调整。所有日期和时间以马来西亚时间为准。点击日期查看任务。</p>
      </section>

      <div className="calendar-grid">
        {visits.map((v) => {
          const isSelected = v.visitId === activeVisitId;
          const p = progressByVisit[v.visitId];
          const doneNum = p?.completedTaskIds.length || 0;
          return (
            <button
              key={v.visitId}
              type="button"
              className={`calendar-card ${isSelected ? 'is-active' : ''}`}
              onClick={() => onSelectVisit(v.visitId)}
            >
              <div className="calendar-card-top">
                <div className="calendar-date">
                  <Calendar size={15} />
                  <span>
                    {v.date} · {v.weekday}
                  </span>
                </div>
                <span className="visit-num">{v.kind==='check'?'临时检查':`第 ${v.visitNumber} 次`}</span>
              </div>

              <div className="tag-row">
                <span className={`tag ${v.cleanMode === 'A_LOCAL_MOP' ? 'tag-amber' : 'tag-sage'}`}>
                  {v.cleanMode === 'A_LOCAL_MOP' ? (
                    <>
                      <Sparkles size={11} /> A类：局部扫 → 全屋拖
                    </>
                  ) : (
                    <>
                      <Wind size={11} /> B类：全屋扫地
                    </>
                  )}
                </span>
                {v.maintenanceFlags.washFountain && (
                  <span className="tag tag-amber">
                    <Droplets size={11} /> 洗饮水机
                  </span>
                )}
                {v.maintenanceFlags.refillLitterPlanned && <span className="tag tag-danger">补/换猫砂</span>}
                {v.maintenanceFlags.replaceFilter && <span className="tag tag-amber">换滤芯</span>}
              </div>

              {v.customNotes && <p className="calendar-note">{v.customNotes}</p>}

              <div className="calendar-card-foot">
                <span>{v.recommendedWindow}</span>
                <span className="calendar-status">
                  <CheckCircle2 size={13} /> {p?.status==='completed'?'已提交完成':p?.status==='deferred'?'已记录延期':`已勾选 ${doneNum} 项`}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
