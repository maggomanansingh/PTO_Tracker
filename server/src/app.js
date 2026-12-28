import express from "express";
import Healthrouter from './routes/health.route.js'

const app = express()

app.use("/healthcheck",Healthrouter);

export {app}