import type { PortalStoreState } from '../src/types/care.ts';
// Non-residential template. Actual household data must stay outside Git.
const template:PortalStoreState = {
  "activeVisitId": "visit-1",
  "temporaryNotice": "尚未导入正式资料。主人请导入私有资料或在管理页设置。",
  "visits": [],
  "customTasks": [],
  "routineTasks": [
    {
      "id": "task-entry",
      "phase": "entry",
      "title": "进门防护与现场巡检",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "每次必做",
      "badgeKind": "routine"
    },
    {
      "id": "task-cats",
      "phase": "pets",
      "title": "确认猫咪安全并记录梳毛",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "每次必做",
      "badgeKind": "routine"
    },
    {
      "id": "task-feeder",
      "phase": "devices",
      "title": "检查喂食器与确认喂养",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "每次必做",
      "badgeKind": "routine"
    },
    {
      "id": "task-water",
      "phase": "devices",
      "title": "检查水量与正常出水",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "每次必做",
      "badgeKind": "routine"
    },
    {
      "id": "task-petkit-litter",
      "phase": "devices",
      "title": "猫砂盆检查与更换垃圾袋",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "强制安全检查",
      "badgeKind": "critical",
      "safetyGate": "litter_double_ok"
    },
    {
      "id": "task-narwal-j1",
      "phase": "devices",
      "title": "A类：局部扫地后换拖地",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "A类",
      "badgeKind": "routine",
      "safetyGate": "narwal_floor_safe",
      "requiresOwnerRemote": true,
      "appliesToMode": [
        "A_LOCAL_MOP"
      ]
    },
    {
      "id": "task-narwal-b",
      "phase": "devices",
      "title": "B类：更换扫地模块全屋扫地",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "B类",
      "badgeKind": "routine",
      "safetyGate": "narwal_floor_safe",
      "appliesToMode": [
        "B_WHOLE_SWEEP"
      ]
    },
    {
      "id": "task-furniture-vacuum",
      "phase": "cleaning",
      "title": "滚毛与吸尘器清洁",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "每次必做",
      "badgeKind": "routine"
    },
    {
      "id": "task-exit-safety",
      "phase": "exit",
      "title": "离开前检查与大门锁紧",
      "summary": "按主人已确认的清单操作，并如实记录未完成事项。",
      "steps": [
        {
          "id": "s1",
          "text": "请主人补充已确认的操作说明。"
        }
      ],
      "mediaIds": [],
      "badgeText": "离开强制检查",
      "badgeKind": "critical",
      "safetyGate": "door_lock_check"
    }
  ],
  "progressByVisit": {},
  "settings": {
    "waterEveryVisits": 2,
    "filterDays": 14,
    "litterDays": 14,
    "lastFilterDate": "",
    "lastLitterDate": "",
    "lastWaterDate": "",
    "waterTopupRule": "待主人根据实际消耗调整。",
    "taurinePlan": "待主人填写原已确认方案，不自行调整剂量。",
    "reminderTime": "09:00",
    "narwalModule": "unknown",
    "narwalState": "unknown"
  },
  "guides": [],
  "cats": [
    {
      "id": "cat-curry",
      "name": "猫咪1",
      "breedDesc": "待主人填写",
      "genderAge": "待主人填写",
      "touchRule": "按主人确认的接触规则，不强迫猫咪。",
      "touchLevel": "caution",
      "careNotes": [
        "尽量梳毛，不配合时记录原因。"
      ],
      "mediaId": "img_cats_guide"
    },
    {
      "id": "cat-puff",
      "name": "猫咪2",
      "breedDesc": "待主人填写",
      "genderAge": "待主人填写",
      "touchRule": "按主人确认的接触规则，不强迫猫咪。",
      "touchLevel": "gentle",
      "careNotes": [
        "尽量梳毛，不配合时记录原因。"
      ],
      "mediaId": "img_cats_guide"
    }
  ],
  "supplies": [],
  "media": {},
  "pendingItems": [
    "正式上门日期",
    "维护基准日期",
    "真实图片与视频",
    "猫咪档案与已确认的喂养方案"
  ]
};
export const createTemplate=():PortalStoreState=>structuredClone(template);
