import { saveFitDataToPod } from "./saveFitDataToPod";
import { ensureHealthFolderExists } from "./ensureHealthFolderExists";

import { fetchGeneralFitData } from "../services/googleFit/fetchGeneralFitData";
import { fetchSleepData } from "../services/googleFit/fetchSleepData";
import { processFitData } from "../services/googleFit/processFitData";
import { processSleepData } from "../services/googleFit/processSleepData";
import { MetricKey } from "../auth/fitScopes";

export async function syncGoogleToPod(
  podBaseUrl: string,
  googleToken: string,
  selected: Partial<Record<MetricKey, boolean>>,
  fetcher: typeof fetch
) {
  await ensureHealthFolderExists(podBaseUrl, fetcher);

  const rawFit = await fetchGeneralFitData(googleToken).catch(() => null);
  const rawSleep = selected.sleep
    ? await fetchSleepData(googleToken).catch(() => null)
    : null;

  const { steps = [], calories = [], heartRates = [], weights = [] } =
    rawFit
      ? processFitData(rawFit)
      : { steps: [], calories: [], heartRates: [], weights: [] };

  const sleep = rawSleep
    ? processSleepData(rawSleep.point ?? []).map((e) => ({
        timestamp: e.wakeTimestamp,
        value: e.totalSleepHours,
      }))
    : [];

  // The worker is the sole writer of the three detailed tour interval files.
  const jobs: Promise<void>[] = [];

  if (selected.steps && steps.length) {
    jobs.push(
      saveFitDataToPod(fetcher, podBaseUrl, "steps.ttl", "steps", steps)
    );
  }

  if (selected.calories && calories.length) {
    jobs.push(
      saveFitDataToPod(fetcher, podBaseUrl, "calories.ttl", "calories", calories)
    );
  }

  if (selected.heartRate && heartRates.length) {
    jobs.push(
      saveFitDataToPod(fetcher, podBaseUrl, "heartRates.ttl", "heartRate", heartRates)
    );
  }

  if (selected.weight && weights.length) {
    jobs.push(
      saveFitDataToPod(fetcher, podBaseUrl, "weight.ttl", "weight", weights)
    );
  }

  if (selected.sleep && sleep.length) {
    jobs.push(
      saveFitDataToPod(fetcher, podBaseUrl, "sleep.ttl", "sleepHours", sleep)
    );
  }

  await Promise.all(jobs);
}
