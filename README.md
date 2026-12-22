# Virtual Line System (Node.js)

All settings, including the Firebase key, are in one file: `.env`.
It is in `.gitignore`. Never commit or share it.

## Run locally (Node 20 or newer)
    npm ci
    npm start
Open http://localhost:5000

## Upload to GitHub (empty private repository)
    git init
    git add .
    git commit -m "Node.js version"
    git branch -M main
    git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
    git push -u origin main

## Deploy on Render
1. New > Blueprint > choose the repository.
2. Open the new service > Environment > Secret Files > Add file.
   File name: `.env`. Contents: paste your whole `.env`. Save and deploy.

No other settings are needed. The first deploy may report a missing configuration until the file is added.

On Render the app switches SMTP port 587 to 2525 and pings itself every 10 minutes so the free
service stays awake. The ping is a workaround and Render may still restart or suspend free services.
If reminders stop, use an external cron: POST /api/run-reminders with header X-Cron-Secret.

## Tests
    npm test
