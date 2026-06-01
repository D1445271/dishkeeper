// app/routes/syncRoutes.ts
import { Router, Request, Response } from 'express';
import { Recipe, Ingredient, Step, sequelize } from '../models';
import { Op } from 'sequelize';

const router = Router();

// ==========================================================================
// 核心離線雙向增量同步 API (POST /)
// ==========================================================================
router.post('/', async (req: Request, res: Response) => {
  const transaction = await sequelize.transaction();
  try {
    const userId = "user-default"; // 模擬認證
    const { lastSyncTimestamp, changes } = req.body;
    const serverTimestamp = new Date();

    // 1. 處理客戶端推送 (Push Changes)
    if (changes && changes.recipes) {
      const { upserted, deleted } = changes.recipes;

      // A. 處理新增或修改 (Upsert)
      if (upserted && Array.isArray(upserted)) {
        for (const r of upserted) {
          // 寫入/更新食譜主表
          const [recipe] = await Recipe.upsert({
            id: r.id,
            userId: userId,
            title: r.title,
            description: r.description,
            category: r.category,
            servings: r.servings || 2,
            prepTime: r.prepTime,
            cookTime: r.cookTime,
            imageUrl: r.imageUrl,
            notes: r.notes,
            rating: r.rating,
            dirty: false, // 已同步，髒標記設為 false
            updatedAt: new Date(r.updatedAt || Date.now())
          }, { transaction });

          // 重設其食材明細 (先刪後加)
          await Ingredient.destroy({ where: { recipeId: r.id }, transaction });
          if (r.ingredients && Array.isArray(r.ingredients)) {
            const ingsToInsert = r.ingredients.map((ing: any) => ({
              recipeId: r.id,
              name: ing.name,
              amount: ing.amount,
              unit: ing.unit,
              category: ing.category || '其他'
            }));
            await Ingredient.bulkCreate(ingsToInsert, { transaction });
          }

          // 重設其步驟明細 (先刪後加)
          await Step.destroy({ where: { recipeId: r.id }, transaction });
          if (r.steps && Array.isArray(r.steps)) {
            const stepsToInsert = r.steps.map((step: any, idx: number) => ({
              recipeId: r.id,
              stepNumber: step.stepNumber || (idx + 1),
              instruction: step.instruction,
              imageUrl: step.imageUrl,
              duration: step.duration || 60
            }));
            await Step.bulkCreate(stepsToInsert, { transaction });
          }
        }
      }

      // B. 處理刪除 (Delete)
      if (deleted && Array.isArray(deleted) && deleted.length > 0) {
        await Recipe.destroy({
          where: {
            id: { [Op.in]: deleted },
            userId: userId
          },
          transaction
        });
      }
    }

    await transaction.commit();

    // 2. 獲取自上次同步以來，伺服器發生的更新 (Pull Changes)
    const lastSyncDate = lastSyncTimestamp ? new Date(lastSyncTimestamp) : new Date(0);

    const serverChangedRecipes = await Recipe.findAll({
      where: {
        userId: userId,
        updatedAt: {
          [Op.gt]: lastSyncDate
        },
        dirty: false // 排除剛剛從本端同步上去的資料
      },
      include: [
        { model: Ingredient, as: 'ingredients' },
        { model: Step, as: 'steps' }
      ]
    });

    return res.status(200).json({
      success: true,
      serverTimestamp: serverTimestamp.toISOString(),
      pulled: {
        recipes: {
          upserted: serverChangedRecipes,
          deleted: [] // 可供未來軟刪除 (Soft Delete) 資料擴充
        }
      }
    });

  } catch (err: any) {
    await transaction.rollback();
    console.error('[Sync Error]:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
