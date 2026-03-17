#!/usr/bin/env node
import { startServer } from "./index.js";

const port = parseInt(process.env.PORT ?? "8080", 10);
startServer(port);
