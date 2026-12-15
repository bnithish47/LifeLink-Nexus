import { Router } from 'express';
import { prisma } from '../repositories/prisma.client.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// GET /hospitals — list active hospitals (authenticated)
router.get('/', authenticate, async (req, res, next) => {
  try {
    const hospitals = await prisma.hospital.findMany({
      where: { activeStatus: true },
      orderBy: [{ availableBeds: 'desc' }, { traumaLevel: 'asc' }],
    });
    res.status(200).json({
      status: 'success',
      data: { hospitals, count: hospitals.length },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
