// app/routes/mealPlanRoutes.ts
import { Router, Request, Response } from 'express';
import { MealPlan, Recipe } from '../models';
import { Op } from 'sequelize';

const router = Router();

// ==========================================================================
// 1. 取得指定日期範圍之膳食排程 (GET /)
// ==========================================================================
router.get('/', async (req: Request, res: Response) => {
  try {
    const userId = "user-default";
    const { startDate, endDate } = req.query;

    const whereClause: any = { userId };
    
    // 支援日期區間篩選
    if (startDate && endDate) {
      whereClause.planDate = {
        [Op.between]: [new Date(startDate as string), new Date(endDate as string)]
      };
    }

    const plans = await MealPlan.findAll({
      where: whereClause,
      include: [
        { model: Recipe, as: 'recipe', attributes: ['id', 'title', 'imageUrl', 'category'] }
      ],
      order: [['planDate', 'ASC'], ['mealType', 'ASC']]
    });

    return res.status(200).json({ success: true, data: plans });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================================================
// 2. 新增食譜排程排入日曆 (POST /)
// ==========================================================================
router.post('/', async (req: Request, res: Response) => {
  try {
    const userId = "user-default";
    const { recipeId, planDate, mealType } = req.body;

    if (!recipeId || !planDate || !mealType) {
      return res.status(400).json({ success: false, error: '請提供完整的排程資訊 (recipeId, planDate, mealType)' });
    }

    // 檢查目標食譜是否存在
    const recipeExists = await Recipe.findByPk(recipeId);
    if (!recipeExists) {
      return res.status(404).json({ success: false, error: '找不到該食譜以供排程' });
    }

    // 新增排程
    const plan = await MealPlan.create({
      userId,
      recipeId,
      planDate: new Date(planDate),
      mealType
    });

    const fullPlan = await MealPlan.findByPk(plan.id, {
      include: [{ model: Recipe, as: 'recipe', attributes: ['id', 'title', 'imageUrl', 'category'] }]
    });

    return res.status(201).json({ success: true, data: fullPlan });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================================================
// 3. 移除指定膳食排程 (DELETE /:id)
// ==========================================================================
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const plan = await MealPlan.findByPk(id);
    
    if (!plan) {
      return res.status(404).json({ success: false, error: '找不到欲移除的膳食計畫' });
    }

    await plan.destroy();
    return res.status(200).json({ success: true, message: '膳食計畫已移除' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
