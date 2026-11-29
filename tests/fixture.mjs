import { createTemplate } from '../server/template.ts';
import { weekdayMY } from '../src/domain.ts';
export function createTestSeed(){
 const s=createTemplate();let d=new Date('2036-12-03T12:00:00Z');
 s.visits=Array.from({length:14},(_,i)=>{if(i)d=new Date(+d+(i%2?4:3)*86400000);const date=d.toISOString().slice(0,10);return {visitId:`visit-${i+1}`,visitNumber:i+1,date,weekday:weekdayMY(date),recommendedWindow:'测试时段',cleanMode:i%2?'B_WHOLE_SWEEP':'A_LOCAL_MOP',kind:'regular',maintenanceFlags:{washFountain:false,refillLitterPlanned:false,replaceFilter:false}};});
 return s;
}
