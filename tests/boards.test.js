const test=require('node:test'),assert=require('node:assert/strict')
const {extract}=require('../src/core/discovery/alerts'),{search}=require('../src/core/discovery/boards')
test('selected job sites only, ignore senior titles and lookalike domains',()=>{
 const msg={payload:{headers:[{name:'From',value:'Jobs <alerts@naukri.com>'}],mimeType:'text/html',body:{data:Buffer.from('<a href="https://www.naukri.com/job-1">Cloud Intern</a><a href="https://naukri.com.example.org/job">Java Intern</a><a href="https://naukri.com/job-2">Senior DevOps</a>').toString('base64url')}}}
 assert.equal(extract(msg,['Indeed']).length,0)
 assert.equal(extract(msg,['Naukri']).length,1)
 assert.match(search('Naukri','Java Developer','Pune'),/java-developer-jobs-in-pune/)
 assert.match(search('Indeed','Cloud Intern','Hyderabad'),/Cloud%20Intern&l=Hyderabad/)
})
