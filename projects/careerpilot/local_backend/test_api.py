import os,tempfile,unittest,uuid
os.environ['CAREERPILOT_DATA']=tempfile.mkdtemp()
from fastapi.testclient import TestClient
from local_backend.main import app
class TestAPI(unittest.TestCase):
 def setUp(self):
  self.a=TestClient(app);self.b=TestClient(app)
  for c,n in [(self.a,'a'),(self.b,'b')]:
   assert c.post('/api/register',json={'email':f'{n}{uuid.uuid4()}@example.test','password':'long-test-password','name':n}).status_code==200
 def test_state_isolation_revision(self):
  state={'profile':{'weights':[35,20,20,15,10],'target':100,'threshold':70},'resumes':[],'jobs':[],'portals':[],'events':[]}
  self.assertEqual(self.a.put('/api/state',json={'state':state,'revision':0}).status_code,200)
  self.assertEqual(self.b.get('/api/state').json()['state'],{})
  self.assertEqual(self.a.put('/api/state',json={'state':state,'revision':0}).status_code,409)
  self.assertEqual(self.a.get('/api/state').json()['revision'],1)
  self.assertEqual(self.a.delete('/api/state').status_code,200)
  self.assertEqual(self.a.get('/api/state').json()['state'],{})
 def test_file_and_logout(self):
  r=str(uuid.uuid4())
  self.assertEqual(self.a.put('/api/resumes/'+r+'?name=resume.pdf',content=b'%PDF-1.7 fake').status_code,200)
  self.assertEqual(self.b.get('/api/resumes/'+r).status_code,404)
  self.assertEqual(self.a.get('/api/resumes/'+r).content,b'%PDF-1.7 fake')
  self.assertEqual(self.a.put('/api/resumes/'+str(uuid.uuid4())+'?name=evil.pdf',content=b'not a pdf').status_code,400)
  self.assertEqual(self.a.post('/api/logout').status_code,200)
  self.assertEqual(self.a.get('/api/state').status_code,401)
 def test_anonymous_and_origin(self):
  self.assertEqual(TestClient(app).get('/api/state').status_code,401)
  self.assertEqual(self.a.delete('/api/state',headers={'Origin':'https://other.test'}).status_code,403)
 def test_discovery_isolated_throttled(self):
  from unittest.mock import AsyncMock,patch
  sid=str(uuid.uuid4())
  source={'id':sid,'provider':'Lever','board':'example','company':'Example','enabled':True}
  state={'profile':{'weights':[35,20,20,15,10],'target':100,'threshold':70},'resumes':[],'jobs':[],'portals':[],'events':[],'sources':[source]}
  self.assertEqual(self.a.put('/api/state',json={'state':state,'revision':0}).status_code,200)
  self.assertEqual(self.b.post('/api/discover',json={'sourceId':sid}).status_code,404)
  with patch('local_backend.main.read_feed',new=AsyncMock(return_value={'jobs':[],'total':0,'truncated':False})) as mock:
   self.assertEqual(self.a.post('/api/discover',json={'sourceId':sid}).status_code,200)
   self.assertEqual(self.a.post('/api/discover',json={'sourceId':sid}).status_code,429)
   mock.assert_awaited_once_with(source)
 def test_feed_normalization(self):
  from local_backend.feeds import normalize,valid_source,url_for
  source={'id':str(uuid.uuid4()),'provider':'Ashby','board':'example','company':'Example','enabled':True}
  self.assertTrue(valid_source(source))
  self.assertEqual(url_for(source),'https://api.ashbyhq.com/posting-api/job-board/example')
  result=normalize(source,{'jobs':[{'title':'Software Engineer','descriptionHtml':'<p>Python</p>','jobUrl':'https://jobs.ashbyhq.com/example/1','isRemote':True},{'title':'Unlisted','jobUrl':'https://jobs.ashbyhq.com/example/2','isListed':False}]})
  self.assertEqual(result['jobs'][0]['description'],'Python');self.assertEqual(result['jobs'][0]['workMode'],'Remote');self.assertEqual(len(result['jobs']),1)
if __name__=='__main__':unittest.main()
