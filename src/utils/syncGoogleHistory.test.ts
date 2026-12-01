import { syncGoogleToPod } from './syncGoogleToPod';
import { saveFitDataToPod } from './saveFitDataToPod';
import { fetchGeneralFitData } from '../services/googleFit/fetchGeneralFitData';
jest.mock('./ensureHealthFolderExists', () => ({ ensureHealthFolderExists: async () => {} }));
jest.mock('./saveFitDataToPod', () => ({ saveFitDataToPod: jest.fn() }));
jest.mock('../services/googleFit/fetchGeneralFitData', () => ({ fetchGeneralFitData: jest.fn() }));
afterEach(() => jest.clearAllMocks());
const root = 'https://example.test/qa/';
it('retains existing Pod files on errors or empty Google measurements', async () => {
  (fetchGeneralFitData as jest.Mock).mockRejectedValueOnce(Error('HTTP 503')).mockResolvedValueOnce({bucket:[]});
  for (let i=0;i<2;i++) await syncGoogleToPod(root, 'test', {steps:true,calories:true,heartRate:true}, jest.fn());
  expect(saveFitDataToPod).not.toHaveBeenCalled();
});
it('writes only the daily file when the browser receives steps', async () => {
  (fetchGeneralFitData as jest.Mock).mockResolvedValue({bucket:[{dataset:[{dataSourceId:'step_count',point:[{startTimeNanos:'1700000000000000000',value:[{intVal:17}]}]}]}]});
  await syncGoogleToPod(root, 'test', {steps:true}, jest.fn());
  expect((saveFitDataToPod as jest.Mock).mock.calls.map(call => call[2])).toEqual(['steps.ttl']);
});
