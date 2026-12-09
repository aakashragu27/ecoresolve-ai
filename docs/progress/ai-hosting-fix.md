# Fix: Hugging Face "Docker" option disabled (task M2, Fri 4)

*Written 7 Dec 2026. Replaces step M2 in [phase-b-thu3-sun6-report.md](phase-b-thu3-sun6-report.md).*

## 1. What happened

The **New Space** page shows Gradio and Docker as **Paid** and says: *"Gradio and Docker Spaces require a paid plan. Static Spaces stay free for everyone. To create a Space that runs on compute, subscribe to PRO."*

- **Cause:** a Hugging Face policy change in mid-2026. Creating any Space that runs code now needs a PRO account, about US$9 a month. The Hub docs and a staff reply on the forum both confirm it.
- **It is not your account.** The 10 Nov account date, quotas and settings are all fine.
- **Static Spaces don't help.** They only serve HTML files and cannot run Python, torch or FastAPI.
- **The plan's assumption broke:** decision D1, "free CPU basic, no card needed", is no longer true.

**Nothing in the code is wrong.** `ai-service/Dockerfile` is a standard image that runs on any Docker host, so the fix is to point it at another host.

## 2. Choose one option

| | Option | Cost | Card? | Code change | Setup | Verdict |
|---|---|---|---|---|---|---|
| **A** | **Google Cloud Run** | ₹0. The free tier covers this load; image storage is about ₹20 a month | Yes, for billing verification | None. New script `deploy_cloudrun.ps1` | about 45 min | ✅ **Recommended** |
| B | Hugging Face PRO, 1 month | about US$9 (₹800) | Yes, it's a charge | None. Existing `deploy_space.ps1` | about 30 min | Simplest, if you're fine paying |
| C | Azure for Students | ₹0, uses the US$100 student credit | **No**, verified with a college email | None | about 60 min | Use if you have no card |
| D | Your laptop + Cloudflare tunnel | ₹0 | No | None | about 10 min | **Demo backup only.** The laptop must stay on and the URL changes every run |

**Why A:**
- It is the only option that is both free and always on, with sleep when idle like a Space.
- It needs no Docker on your laptop, because Google builds the image from the Dockerfile.
- It runs Linux, so ChromaDB works.
- I measured the models at about **600 MB** after loading on your laptop, so a 2 GiB container is enough. This also confirms that Render's 512 MB was too small.

**Free-tier check for A:**
- Monthly free tier: about 180,000 vCPU-seconds and 360,000 GiB-seconds (Google's pricing page shows higher figures).
- At 2 GiB that is at least **50 hours of active instance time a month**.
- You are only billed while a request is running. 100 demo reports at about 1 s each is roughly 3 minutes.

---

## 3. Option A: Google Cloud Run (step by step)

### A1 · Create the project with billing, about 10 min
1. Go to <https://console.cloud.google.com> and sign in with a personal Google account.
2. Start the free trial or set up billing.
   - Indian Visa, Mastercard and RuPay cards with **online/international transactions enabled** work.
   - Google charges about ₹2 to verify the card and then refunds it.
   - New accounts also get US$300 of trial credit for 90 days.
3. Top bar → project picker → **New Project**, named `ecoresolve-ai`. Note the **Project ID**, for example `ecoresolve-ai-482113`.

### A2 · Add a budget alert so you can't get a surprise bill, about 3 min
> **You are on the Free Trial (₹27,732 credit, 90 days).** A trial account is **never charged automatically**: when the credit or the 90 days run out, services stop unless you click **Upgrade**. **Don't click Upgrade** (or dismiss it). The trial lasts until about March, well after 20 Dec. The budget below just warns you early if something uses more than expected.

Go to **Billing → Budgets & caps → Create budget**. The form has 4 steps:

1. **Define**
   - Budget type: select **Alerts only (available to all services)**.
   - Name: `ecoresolve-ai`.
   - Click **Next**.
   - Don't use *Spend cap enforcement*. It pauses the services when the cap is reached, which could stop the AI service in the middle of a demo. With the trial, `--max-instances 1` and the alerts, you don't need it.
2. **Scope**
   - Time range: **Monthly**.
   - Projects: **ecoresolve-ai** only.
   - Services: **All services**.
   - Under **Credits**, **untick "Promotions and others"**. The trial credit counts as a promotion; if it stays ticked, the credit cancels out every cost, the budget always reads ₹0, and the alerts never fire.
   - Click **Next**.
3. **Amount**
   - Budget type: **Specified amount**.
   - Target amount: **₹200**.
   - Click **Next**.
4. **Actions**
   - Alert thresholds, all of trigger type **Actual**: **50 %** (₹100), **90 %** (₹180), **100 %** (₹200).
   - Tick **Email alerts to billing admins and users**.
   - Click **Finish**.

Cost data can take a day to appear, so an empty "Cost trend" chart is normal.

### A3 · Install the Google Cloud CLI, about 10 min
In a normal PowerShell window:
```powershell
winget install --id Google.CloudSDK -e
```
Close and reopen the terminal, then run:
```powershell
gcloud auth login                              # opens the browser
gcloud config set project <your-project-id>
```

> **"gcloud is not recognized"** in the VS Code terminal means the install worked, but VS Code still uses the PATH from before the install. Opening a new terminal tab is not enough. **Close VS Code completely and open it again.** To fix only the current terminal instead, run:
> ```powershell
> $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
> ```
> The CLI is in `%LOCALAPPDATA%\Google\Cloud SDK\google-cloud-sdk\bin`, so `& "$env:LOCALAPPDATA\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd" auth login` also works without changing PATH.
>
> If Smart App Control blocks the installer, download the signed installer from <https://cloud.google.com/sdk/docs/install> instead. Google signs it, so it is normally allowed.

### A4 · Deploy, about 5 min of your time plus 10–15 min of build
From the repo root:
```powershell
powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_cloudrun.ps1
```
- The first time, gcloud asks to create an Artifact Registry repository called `cloud-run-source-deploy`. Answer **Y**. The script passes `--quiet`, so it may create it automatically.
- Cloud Build uploads `ai-service/` (`.gcloudignore` leaves out `.venv`, tests and photos), installs torch and downloads both models into the image.
- The script prints the service URL, for example `https://ecoresolve-ai-xxxxx-uc.a.run.app`.

### A5 · Verify the service, about 2 min
Open `<url>/health`. The first call after idle takes 20–40 s. **Expected:**
- `"modelsLoaded": true`
- every agent `live`
- **`"recommendation": "chroma"`**
- `"knowledgeBaseEntries": 35`

| If you see | Do this |
|---|---|
| `recommendation: "memory"` | It still works with the same results. ChromaDB didn't import: check **Cloud Run → ecoresolve-ai → Logs** and note it in issues-log #7 |
| `Memory limit of 2048 MiB exceeded` in the logs | Re-run the script with `-Memory 3Gi` |
| The build fails at `pip install` | Open the Cloud Build log link the script printed, copy the last 30 lines into issues-log #10, and fix the pin |
| `PERMISSION_DENIED: Build failed because the default service account is missing required IAM permissions` | The project's Compute default service account has no roles (new projects no longer get them automatically). The script now grants `roles/run.builder` itself. Wait 2 min and run A4 again. Manual fix: section **A4a** below |
| Other `PERMISSION_DENIED` / billing error | Billing is not linked to this project (A1 step 2) |

### A4a · Fix the "default service account is missing required IAM permissions" error (8 Dec)
This happened on the first deploy: Google refused the build (HTTP 403) **before** it started, so no Cloud Build log exists. The current script fixes it automatically. To do it by hand instead:

**Option 1, terminal:**
```powershell
$num = gcloud projects describe ecoresolve-ai --format "value(projectNumber)"
gcloud projects add-iam-policy-binding ecoresolve-ai --member "serviceAccount:$num-compute@developer.gserviceaccount.com" --role roles/run.builder --condition None
gcloud projects add-iam-policy-binding ecoresolve-ai --member "serviceAccount:$num-compute@developer.gserviceaccount.com" --role roles/serviceusage.serviceUsageConsumer --condition None
```
**Option 2, console:**
1. Go to **IAM & Admin → IAM → Grant access**.
2. New principals: `<project-number>-compute@developer.gserviceaccount.com`.
3. Add the roles **Cloud Run Builder** and **Service Usage Consumer**.
4. Click **Save**.

Wait 1–2 minutes for the change to take effect, then run A4 again.

### A6 · Connect the Node API on Render, about 5 min
1. In the Render dashboard, open the API service → **Environment** → set `AI_SERVICE_URL` = the Cloud Run URL with **no trailing slash**.
2. Save. Render redeploys automatically.
3. Open `https://<render-api>/api/health/ai`. It should return the same JSON as A5.

### A7 · End-to-end check (continues as M5 in the main report)
1. Sign in as a demo citizen and submit a report with a photo. The citizen should see "Report received" straight away.
2. Wait about 10 s, then open the report. Category, priority and recommendation should be filled in.
3. Sign in as the reviewer, open the report and click **Download PDF**.

### A8 · Before each demo, and after the project
- **Before a demo:** open `/api/health/ai` a minute early to wake the container. Same as the old L2 note.
- **To redeploy after a code change:** run the A4 command again.
- **After evaluation (after 20 Dec):** `gcloud run services delete ecoresolve-ai --region us-central1`, then delete the `cloud-run-source-deploy` image in **Artifact Registry**. Or simply shut down the project.

---

## 4. Option B: Hugging Face PRO
1. Go to huggingface.co → **Subscribe to PRO** (button on that same page) and pay with a card.
2. Follow the original **M2** in the main report unchanged: New Space → **Docker** → Blank → **CPU basic** → then run `deploy_space.ps1`.
3. Cancel the subscription after 20 Dec: Settings → Billing.

## 5. Option C: Azure for Students (no card)
1. Go to <https://azure.microsoft.com/free/students> → **Start free** and verify with your **college email**. You get US$100 of credit and no card is asked for.
2. Install the CLI with `winget install --id Microsoft.AzureCLI -e`, reopen the terminal, then run `az login`.
3. Deploy. Azure builds the image in its own registry, paid from your credit at about US$5 a month:
   ```powershell
   az extension add --name containerapp --upgrade
   az group create --name ecoresolve --location centralindia
   az containerapp up --name ecoresolve-ai --resource-group ecoresolve --location centralindia `
       --source ai-service --ingress external --target-port 7860
   az containerapp update --name ecoresolve-ai --resource-group ecoresolve `
       --cpu 1 --memory 2Gi --min-replicas 0 --max-replicas 1
   ```
4. The URL is printed as `https://ecoresolve-ai.<random>.centralindia.azurecontainerapps.io`. Then continue with A5–A7, using this URL.
5. After the project, run `az group delete --name ecoresolve` to delete everything.

## 6. Option D: laptop + tunnel (keep this as the viva backup)
Your laptop already runs the service with the real models (verified on your eval photos).
```powershell
winget install --id Cloudflare.cloudflared -e
# terminal 1
cd ai-service; .venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
# terminal 2
cloudflared tunnel --url http://localhost:8000
```
- Copy the `https://<words>.trycloudflare.com` URL into Render's `AI_SERVICE_URL`.
- The URL changes every time cloudflared starts, so update Render each time.
- On Windows the recommender uses the in-memory store, which gives the same results as ChromaDB (issues-log #7).

---

## 7. Records to update after deploying
| Where | Change |
|---|---|
| `docs/issues-log.md` #10 | Already added. Fill in which option you chose and the result |
| Main report, decision **D1** and Fri 4 row | Note that the host changed, and why. Done for the wording; tick it when deployed |
| `README.md`, the deploy section | A Cloud Run section has been added. Delete the option you didn't use |
| `ecoresolve-secrets` | Service URL and project ID. **Not** the card or tokens in the repo |
| Viva answer for "Why this host?" | "Render's 512 MB can't hold torch and two models (measured about 600 MB). Hugging Face moved Docker Spaces to paid in 2026, so I used Cloud Run's free tier with the same Docker image. Portability was the reason for using Docker." |
| Chapter 3 / hours log | Add about 1 h for "hosting change" on 7 Dec |

## Sources
- [Hugging Face forum: Docker SDK now marked as paid](https://discuss.huggingface.co/t/docker-sdk-now-marked-as-paid-when-creating-a-new-space/177580/5)
- [Hugging Face Hub docs: Spaces overview](https://huggingface.co/docs/hub/en/spaces-overview)
- [Hugging Face pricing](https://huggingface.co/pricing)
- [Cloud Run pricing](https://cloud.google.com/run/pricing/?authuser=2)
- [Cloud Run memory limits](https://docs.cloud.google.com/run/docs/configuring/services/memory-limits?hl=da)
- [Azure for Students offer](https://azure.microsoft.com/en-us/pricing/offers/students/)
