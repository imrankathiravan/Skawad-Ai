const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();const pageErrors=[];
  page.on('pageerror',err=>pageErrors.push(err.message));
  await page.goto(process.env.PREVIEW_URL||'http://127.0.0.1:4216/v34-review/jadual-waktu.html');
  await page.waitForFunction(()=>document.querySelector('#lessons').textContent==='10');
  assert.equal(await page.locator('.lesson').count(),10);
  await page.selectOption('#entity','T01');assert.equal(await page.locator('.lesson').count(),3);
  await page.selectOption('#view','class');await page.selectOption('#entity','2A');assert.equal(await page.locator('.lesson').count(),5);
  await page.selectOption('#day','1');assert.equal(await page.locator('.lesson').count(),3);
  await page.selectOption('#session','Petang');assert.equal(await page.locator('.lesson').count(),0);
  await page.selectOption('#session','');await page.selectOption('#day','');await page.selectOption('#entity','');
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:900});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);
  }
  await page.setInputFiles('#csv-file',{name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('wrong,columns\nA,B')});
  await page.waitForFunction(()=>!document.querySelector('#errors').hidden);
  assert.equal(await page.locator('.lesson').count(),0);
  assert.match(await page.locator('#import-status').textContent(),/tidak diterima/);
  await page.click('#sample');assert.equal(await page.locator('.lesson').count(),10);
  await page.click('#clear');assert.equal(await page.locator('.lesson').count(),0);
  assert.equal(await page.locator('#lessons').textContent(),'0');
  await page.click('#sample');
  const download=page.waitForEvent('download');await page.click('#template');assert.equal((await download).suggestedFilename(),'skawad-jadual-template.csv');
  assert.deepEqual(pageErrors,[]);
  console.log('Browser preview: sample, teacher/class/session/day filtering, invalid upload, reset, template download, 4 responsive widths and no script errors passed.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
