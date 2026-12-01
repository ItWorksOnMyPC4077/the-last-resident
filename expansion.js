'use strict';
// The quarantine wing opens after restoring the original generator.
const QuarantineWing = {
  stages:[GameLanguage.text("تخلیهٔ آب گلخانه"),GameLanguage.text("کارت آزمایشگاه"),GameLanguage.text("ارسال پیام نجات")],
  notes:{
    valves:{title:GameLanguage.text("دفتر باغبان"),text:GameLanguage.text("آب به راهروی بایگانی رسیده. هر شیر یک فشار دارد: ۲، ۳، ۵ و ۷. فشار دقیقاً باید ۱۰ باشد؛ فقط دو شیر باز بماند. شیر ۵ زنگ زده و نباید باز شود. پس از تخلیه، در بایگانی آزاد می‌شود.")},
    archive:{title:GameLanguage.text("ثبت ورود کارکنان"),text:GameLanguage.text("رمز کارت‌خوان از تعداد پنجره‌های چهار بخش ساخته شده، نه از شمارهٔ اتاق‌ها. درمانگاه ۲ پنجره، کتابخانه ۴ پنجره، گلخانه ۷ پنجره و برج ۱ پنجره دارد. ترتیب روی کارت: گلخانه، درمانگاه، برج، کتابخانه.")},
    radio:{title:GameLanguage.text("دستور رادیوی اضطراری"),text:GameLanguage.text("فرکانس نجات: ۱۰۴ مگاهرتز. ایستگاه تا دریافت علامت صحیح جواب نمی‌دهد: سه علامت کوتاه، سه علامت بلند، سه علامت کوتاه. ابتدا آزمایشگاه را پاک‌سازی کن؛ سپس با رادیوی برج پیام بفرست. بدون تأیید رادیویی، درِ قرنطینه باز نمی‌شود.")}
  },
  install(rooms,prop,door){
    rooms.generator.doors.push(door('gen-garden',11.3,4.5,'garden',{x:1.6,y:5},GameLanguage.text("بال شرقی — گلخانه"),'y','power'));
    rooms.garden={name:GameLanguage.text("گلخانهٔ متروک"),english:'GREENHOUSE',cam:'06',wall:'#344a3d',floor:'#34443a',light:'#a9c798',carpet:false,
      props:[prop('plant',3,2,1,1,2.2),prop('plant',6,2,1,1,2.5),prop('plant',9,2,1,1,2.4),prop('plant',3,7,1,1,2),prop('plant',8,7.8,1,1,2),prop('pipes',.4,4,.3,5,2.4,{solid:false}),prop('generator',8.8,4,1.5,.8,1.5),prop('table',5,5,1.5,.9,.8)],
      doors:[door('garden-gen',.65,5,'generator',{x:10.1,y:4.5},GameLanguage.text("ژنراتور"),'y'),door('garden-archive',11.35,5,'archive',{x:1.6,y:5},GameLanguage.text("بایگانی آب‌گرفته"),'y','drain')],
      interact:[{id:'valves',type:'note',note:'valves',x:5,y:5.9,label:GameLanguage.text("دفتر باغبان")},{id:'drain',type:'wing',stage:0,x:8.8,y:4.9,label:GameLanguage.text("شیرهای تخلیهٔ آب")}],
      zombies:[{x:7,y:5.7,hp:130,speed:.85},{x:4,y:8.6,hp:100,speed:1.03}],pickups:[{id:'garden-ammo',type:'ammo',amount:7,x:2,y:8.8},{id:'garden-med',type:'med',amount:1,x:10,y:8.6}]};
    rooms.archive={name:GameLanguage.text("بایگانی قرنطینه"),english:'ARCHIVE',cam:'07',wall:'#4a3c32',floor:'#4a4032',light:'#cfaa79',carpet:true,
      props:[prop('shelf',3,.7,3,.7,3),prop('shelf',8,.7,3,.7,3),prop('cabinet',4.5,4,1.4,.8,2),prop('cabinet',8,6.5,1.4,.8,2),prop('table',5.5,7.8,1.6,1,.9),prop('crate',9.5,2,1,1,.9)],
      doors:[door('archive-garden',.65,5,'garden',{x:10.2,y:5},GameLanguage.text("گلخانه"),'y'),door('archive-lab',11.35,5,'lab',{x:1.6,y:5},GameLanguage.text("آزمایشگاه سپیده"),'y','card')],
      interact:[{id:'archive-note',type:'note',note:'archive',x:5.5,y:8.6,label:GameLanguage.text("ثبت ورود کارکنان")},{id:'card',type:'wing',stage:1,x:9.5,y:3,label:GameLanguage.text("صندوق کارت دسترسی")}],
      zombies:[{x:6.5,y:4,hp:130,speed:.9},{x:9.5,y:8.5,hp:100,speed:.9}],pickups:[{id:'archive-ammo',type:'ammo',amount:14,x:2,y:2},{id:'archive-med',type:'med',amount:1,x:2,y:8}]};
    rooms.lab={name:GameLanguage.text("آزمایشگاه سپیده"),english:'LABORATORY',cam:'08',wall:'#34474c',floor:'#46514b',light:'#a9d2cd',carpet:false,
      props:[prop('bed',4,3,1.4,2.4,.7),prop('bed',8,3,1.4,2.4,.7),prop('generator',6,.8,2,1,2),prop('table',6,7.5,2,1,1),prop('barrel',10,7.5,.8,.8,1.3),prop('cabinet',1.4,1,1.4,.8,2)],
      doors:[door('lab-archive',.65,5,'archive',{x:10.2,y:5},GameLanguage.text("بایگانی"),'y'),door('lab-tower',11.35,5,'tower',{x:1.6,y:5},GameLanguage.text("برج مخابرات"),'y','clear')],
      interact:[{id:'radio-note',type:'note',note:'radio',x:6,y:8.3,label:GameLanguage.text("دستور رادیوی اضطراری")}],
      zombies:[{x:6,y:4.5,hp:240,speed:1,damage:24,boss:true},{x:9,y:6,hp:100,speed:1.05}],pickups:[{id:'lab-ammo',type:'ammo',amount:21,x:2,y:7},{id:'lab-med',type:'med',amount:1,x:2,y:2}]};
    rooms.tower={name:GameLanguage.text("برج مخابرات"),english:'RADIO TOWER',cam:'09',wall:'#35404c',floor:'#3b4149',light:'#b7c7df',carpet:false,
      props:[prop('generator',7,.8,2.5,1.1,1.6),prop('table',5,4.5,2.5,1,1),prop('chair',5,5.5,.6,.6,1.2),prop('cabinet',2,1,1.4,.7,1.7),prop('crate',9,7,1.2,1.2,1.1),prop('pipes',.4,4,.3,4,2.5,{solid:false})],
      doors:[door('tower-lab',.65,5,'lab',{x:10.2,y:5},GameLanguage.text("آزمایشگاه"),'y')],
      interact:[{id:'radio',type:'wing',stage:2,x:7,y:1.9,label:GameLanguage.text("فرستندهٔ اضطراری")},{id:'tower-note',type:'note',note:'radio',x:5,y:5.3,label:GameLanguage.text("راهنمای ارسال پیام")}],zombies:[],pickups:[{id:'tower-med',type:'med',amount:1,x:9,y:8}]};
  }
};
