require('dotenv').config();
const { GoogleGenAI } = require('@google/genai');

const apiKey = process.env.GEMINI_API_KEY;
const client = new GoogleGenAI({ apiKey });

/**
 * Оцінює калорійність страви за текстом за допомогою Gemini API.
 * @param {string} mealText - Опис страви (наприклад, "2 eggs and toast")
 * @returns {Promise<Object|null>} - Об'єкт з даними про калорії або null при помилці
 */
async function estimateCalories(mealText) {
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
        console.error('GEMINI_API_KEY не налаштовано');
        return null;
    }

    const prompt = `
Analyze the following meal description and estimate calories for each item.
Return ONLY a valid JSON object.

Meal: "${mealText}"

The JSON must have the following structure:
{
  "items": [
    {
      "name": "product name",
      "grams": estimated_weight_in_grams,
      "calories": estimated_calories
    }
  ],
  "total_calories": sum_of_all_calories,
  "confidence": a_number_between_0_and_1_representing_your_certainty
}

Rules:
1. Return ONLY JSON.
2. If multiple items are mentioned, list them all.
3. Be as accurate as possible with weights and calories.
4. If you cannot analyze the meal, return an empty items list and total_calories: 0.
`;

    try {
        const response = await client.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
                responseMimeType: 'application/json'
            }
        });

        const data = JSON.parse(response.text);

        // Валідація
        if (validateResponse(data)) {
            return data;
        } else {
            console.error('Невалідна відповідь від Gemini:', data);
            return null;
        }
    } catch (error) {
        console.error('Помилка при запиті до Gemini:', error);
        return null;
    }
}

function validateResponse(data) {
    if (!data || typeof data !== 'object') return false;
    if (!Array.isArray(data.items)) return false;
    if (typeof data.total_calories !== 'number') return false;
    if (typeof data.confidence !== 'number') return false;
    
    // Перевірка елементів масиву
    for (const item of data.items) {
        if (typeof item.name !== 'string' || 
            typeof item.grams !== 'number' || 
            typeof item.calories !== 'number') {
            return false;
        }
    }
    
    return true;
}

/**
 * Генерує ідеї страв на основі цілі та норми калорій.
 * @param {string} goal - Цілі (lose, maintain, gain)
 * @param {number} recommendedCalories - Рекомендована норма калорій
 * @returns {Promise<string[]>} - Список 3 ідей страв
 */
async function getMealIdeas(goal, recommendedCalories) {
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
        return ['Омлет з овочами', 'Курка з рисом', 'Грецький йогурт з ягодами'];
    }

    const goalLabels = {
        'lose': 'схуднення (дефіцит калорій)',
        'maintain': 'підтримка ваги',
        'gain': 'набір маси (профіцит калорій)'
    };

    const prompt = `
Generate 3 simple and healthy meal ideas for a person with the following goal: ${goalLabels[goal] || goal}.
Daily calorie target: ${recommendedCalories} kcal.

Rules:
1. Provide exactly 3 ideas.
2. Each idea should be short (3-7 words).
3. Use Ukrainian language.
4. Do NOT provide medical advice.
5. Return ONLY a JSON array of strings. Example: ["Страва 1", "Страва 2", "Страва 3"]
`;

    try {
        const response = await client.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
                responseMimeType: 'application/json'
            }
        });

        const ideas = JSON.parse(response.text);
        if (Array.isArray(ideas)) {
            return ideas.slice(0, 3);
        }
        return ['Омлет з овочами', 'Курка з рисом', 'Грецький йогурт з ягодами'];
    } catch (error) {
        console.error('Помилка при отриманні ідей страв:', error);
        return ['Омлет з овочами', 'Курка з рисом', 'Грецький йогурт з ягодами'];
    }
}

module.exports = { estimateCalories, getMealIdeas };
