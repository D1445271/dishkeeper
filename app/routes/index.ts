// app/routes/index.ts
import { Router } from 'express';
import recipeRoutes from './recipeRoutes';
import syncRoutes from './syncRoutes';
import mealPlanRoutes from './mealPlanRoutes';

const router = Router();

// 註冊子路由模組與其網址前綴
router.use('/recipes', recipeRoutes);
router.use('/sync', syncRoutes);
router.use('/meal-plans', mealPlanRoutes);

export default router;
