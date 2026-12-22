import { Router } from "express";

const router = Router();

router.get("/", (req, res) => {
  res.json({
    status: "ok",
    service: "virtual-line-system",
    timestamp: new Date().toISOString(),
  });
});

export default router;
