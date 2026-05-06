require('dotenv').config();
const { Bot, session, InlineKeyboard, Keyboard } = require('grammy');
const { initDB, saveUser, getUser, addMeal, getTodayMeals } = require('./database');
const { estimateCalories, getMealIdeas } = require('./gemini');

// Перевіряємо наявність токена
const token = process.env.BOT_TOKEN;
if (!token) {
    console.error('Помилка: BOT_TOKEN не знайдено в .env файлі!');
    process.exit(1);
}

// Створюємо екземпляр бота
const bot = new Bot(token);

// Використовуємо сесії для збереження стану та даних користувача
bot.use(session({
    initial: () => ({
        step: 'idle',
        profile: {}
    }),
}));

// Ініціалізація бази даних
initDB().then(() => {
    console.log('База даних готова до роботи.');
}).catch(err => {
    console.error('Помилка ініціалізації БД:', err);
});

// Функції для підрахунку калорій
function calculateBMR(weight, height, age, sex) {
    if (sex === 'male') {
        return 10 * weight + 6.25 * height - 5 * age + 5;
    } else {
        return 10 * weight + 6.25 * height - 5 * age - 161;
    }
}

const activityMultipliers = {
    'low': 1.2,
    'light': 1.375,
    'medium': 1.55,
    'high': 1.725
};

function calculateTDEE(bmr, activity) {
    return bmr * (activityMultipliers[activity] || 1.2);
}

// --- Функції обробки команд ---

async function handleMyProfile(ctx) {
    const profile = await getUser(ctx.from.id);

    if (!profile || !profile.age) {
        return ctx.reply('Ваш профіль ще не налаштований. Використовуйте /set_profile.');
    }

    const { age, height, weight, sex, activity_level, bmr, tdee, goal } = profile;

    const activityLabels = {
        'low': 'Низький (1.2)',
        'light': 'Помірний (1.375)',
        'medium': 'Середній (1.55)',
        'high': 'Високий (1.725)'
    };

    const goalLabels = {
        'lose': '🔻 Схуднення',
        'maintain': '⚖️ Підтримка',
        'gain': '🔺 Набір маси'
    };

    ctx.reply(`📊 Ваш профіль:
Вік: ${age}
Зріст: ${height} см
Вага: ${weight} кг
Стать: ${sex === 'male' ? 'Чоловік' : 'Жінка'}
Активність: ${activityLabels[activity_level]}
Ціль: ${goalLabels[goal] || 'Не вказано'}

🔥 BMR: ${bmr.toFixed(2)} ккал
⚡️ TDEE: ${tdee.toFixed(2)} ккал`);
}

async function handlePlan(ctx) {
    const profile = await getUser(ctx.from.id);

    if (!profile || !profile.age) {
        return ctx.reply('Спочатку заповніть профіль через /set_profile');
    }

    if (!profile.goal) {
        return ctx.reply('Оновіть профіль і виберіть вашу ціль (/set_profile)');
    }

    const { tdee, goal } = profile;
    
    let adjustment = 0;
    let goalText = '';
    let explanation = '';

    if (goal === 'lose') {
        adjustment = -400;
        goalText = 'схуднення';
        explanation = 'Це помірний дефіцит калорій для поступового зниження ваги.';
    } else if (goal === 'maintain') {
        adjustment = 0;
        goalText = 'підтримка';
        explanation = 'Ця кількість калорій дозволить вам підтримувати поточну вагу.';
    } else if (goal === 'gain') {
        adjustment = 300;
        goalText = 'набір маси';
        explanation = 'Це невеликий профіцит для поступового набору мʼязової маси.';
    }

    const recommendedCalories = Math.round(tdee + adjustment);

    ctx.reply('Зачекайте, підбираю ідеї страв... 🥗');
    const mealIdeas = await getMealIdeas(goal, recommendedCalories);

    let message = `🎯 Ваша ціль: <b>${goalText}</b>\n\n`;
    message += `🍎 Рекомендована норма: <b>${recommendedCalories} kcal / день</b>\n\n`;
    message += `${explanation}\n\n`;
    message += `💡 <b>Ідеї страв:</b>\n`;
    
    mealIdeas.forEach(idea => {
        message += `🔹 ${idea}\n`;
    });

    message += `\n⚠️ <i>Це загальні рекомендації, а не медична порада.</i>`;

    ctx.reply(message, { parse_mode: 'HTML' });
}

function handleAddMeal(ctx) {
    ctx.session.step = 'awaiting_meal';
    ctx.reply('Що ви їли?');
}

async function handleToday(ctx) {
    const meals = await getTodayMeals(ctx.from.id);
    
    if (meals.length === 0) {
        return ctx.reply('Сьогодні ще немає записаних прийомів їжі. 🍽');
    }

    let totalCalories = 0;
    let message = '🍎 Сьогодні ви зʼїли:\n\n';
    
    meals.forEach((meal, index) => {
        const time = new Date(meal.timestamp + ' UTC').toLocaleTimeString('uk-UA', { 
            hour: '2-digit', 
            minute: '2-digit',
            timeZone: 'Europe/Kyiv'
        });
        message += `${index + 1}. ${meal.raw_text} — <b>${Math.round(meal.calories_estimated)} kcal</b> (${time})\n`;
        totalCalories += meal.calories_estimated;
    });

    message += `\n🔥 Всього: <b>${Math.round(totalCalories)} kcal</b>`;
    ctx.reply(message, { parse_mode: 'HTML' });
}

// Головне меню з кнопками
const mainMenu = new Keyboard()
    .text('📊 Profile').text('📋 Plan').row()
    .text('🍎 Add Meal').text('📅 Today').row()
    .resized();

// Команда /start
bot.command('start', (ctx) => {
    ctx.reply('Привіт! Я бот для підрахунку калорій. Використовуй меню нижче або команди.', {
        reply_markup: mainMenu
    });
});

// Обробка кнопок головного меню
bot.hears('📊 Profile', handleMyProfile);
bot.hears('📋 Plan', handlePlan);
bot.hears('🍎 Add Meal', handleAddMeal);
bot.hears('📅 Today', handleToday);

// Прив'язка команд до функцій
bot.command('my_profile', handleMyProfile);
bot.command('plan', handlePlan);
bot.command('add_meal', handleAddMeal);
bot.command('today', handleToday);

// Команда /help
bot.command('help', (ctx) => {
    ctx.reply('Доступні команди:\n/start - Почати роботу\n/set_profile - Налаштувати профіль\n/my_profile - Переглянути профіль\n/plan - Ваш план харчування\n/add_meal - Додати прийом їжі\n/today - Переглянути за сьогодні\n/help - Список команд');
});

// Команда /set_profile
bot.command('set_profile', (ctx) => {
    ctx.session.step = 'awaiting_age';
    ctx.reply('Введіть ваш вік (від 10 до 100):');
});

// Обробка вводу даних
bot.on('message:text', async (ctx) => {
    const step = ctx.session.step;
    const text = ctx.message.text;

    if (step === 'idle') {
        if (text.toLowerCase() === 'привіт' || text.toLowerCase() === 'hello') {
            return ctx.reply('Привіт! Чим можу допомогти?');
        }
        return ctx.reply('Я отримую твої повідомлення, але зараз я готовий допомогти з профілем або їжею. Спробуй /set_profile або /add_meal.');
    }

    if (step === 'awaiting_meal') {
        const estimation = await estimateCalories(text);

        if (estimation && estimation.total_calories > 0) {
            await addMeal(ctx.from.id, text, estimation.total_calories, JSON.stringify(estimation));
            
            let response = 'Знайдено:\n\n';
            estimation.items.forEach(item => {
                response += `🔹 ${item.name} — ${item.calories} kcal\n`;
            });
            response += `\nВсього: ${estimation.total_calories} kcal\n`;
            response += `Confidence: ${estimation.confidence.toFixed(2)}\n\n`;
            response += 'Примітка: це орієнтовна оцінка калорій.';
            
            ctx.session.step = 'idle';
            return ctx.reply(response);
        } else {
            return ctx.reply('Не вдалося проаналізувати їжу. Спробуйте описати простіше.');
        }
    }

    if (step === 'awaiting_age') {
        const age = parseInt(text);
        if (isNaN(age) || age < 10 || age > 100) {
            return ctx.reply('Будь ласка, введіть коректний вік (число від 10 до 100):');
        }
        ctx.session.profile.age = age;
        ctx.session.step = 'awaiting_height';
        return ctx.reply('Введіть ваш зріст у см (від 100 до 250):');
    }

    if (step === 'awaiting_height') {
        const height = parseInt(text);
        if (isNaN(height) || height < 100 || height > 250) {
            return ctx.reply('Будь ласка, введіть коректний зріст (число від 100 до 250):');
        }
        ctx.session.profile.height = height;
        ctx.session.step = 'awaiting_weight';
        return ctx.reply('Введіть вашу вагу у кг (від 30 до 300):');
    }

    if (step === 'awaiting_weight') {
        const weight = parseInt(text);
        if (isNaN(weight) || weight < 30 || weight > 300) {
            return ctx.reply('Будь ласка, введіть коректну вагу (число від 30 до 300):');
        }
        ctx.session.profile.weight = weight;
        ctx.session.step = 'awaiting_sex';
        
        const keyboard = new InlineKeyboard()
            .text('Чоловік', 'sex_male')
            .text('Жінка', 'sex_female');
        
        return ctx.reply('Виберіть вашу стать:', { reply_markup: keyboard });
    }

    if (step === 'awaiting_activity') {
        // Якщо користувач ввів текст замість натискання кнопки
        return ctx.reply('Будь ласка, оберіть рівень активності за допомогою кнопок.');
    }
});

// Обробка натискання кнопок для статі
bot.callbackQuery(/^sex_(male|female)$/, async (ctx) => {
    if (ctx.session.step !== 'awaiting_sex') return;
    
    const sex = ctx.match[1];
    ctx.session.profile.sex = sex;
    ctx.session.step = 'awaiting_activity';
    
    const keyboard = new InlineKeyboard()
        .text('Низький (low)', 'activity_low').row()
        .text('Помірний (light)', 'activity_light').row()
        .text('Середній (medium)', 'activity_medium').row()
        .text('Високий (high)', 'activity_high');
    
    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Оберіть ваш рівень активності:', { reply_markup: keyboard });
});

// Обробка натискання кнопок для активності
bot.callbackQuery(/^activity_(low|light|medium|high)$/, async (ctx) => {
    if (ctx.session.step !== 'awaiting_activity') return;
    
    const activity = ctx.match[1];
    ctx.session.profile.activity = activity;
    ctx.session.step = 'awaiting_goal';
    
    const keyboard = new InlineKeyboard()
        .text('🔻 Схуднення', 'goal_lose').row()
        .text('⚖️ Підтримка', 'goal_maintain').row()
        .text('🔺 Набір маси', 'goal_gain');
    
    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Яка ваша ціль?', { reply_markup: keyboard });
});

// Обробка натискання кнопок для цілі
bot.callbackQuery(/^goal_(lose|maintain|gain)$/, async (ctx) => {
    if (ctx.session.step !== 'awaiting_goal') return;
    
    const goal = ctx.match[1];
    ctx.session.profile.goal = goal;
    
    const { weight, height, age, sex, activity } = ctx.session.profile;
    const bmr = calculateBMR(weight, height, age, sex);
    const tdee = calculateTDEE(bmr, activity);
    
    // Зберігаємо в БД
    await saveUser({
        telegram_id: ctx.from.id,
        age,
        weight,
        height,
        sex,
        activity_level: activity,
        bmr,
        tdee,
        goal
    });
    
    ctx.session.profile = {}; // Очищаємо тимчасовий профіль у сесії
    ctx.session.step = 'idle';
    
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(`✅ Налаштування завершено і збережено!
Ваш BMR: ${bmr.toFixed(2)} ккал
Ваш TDEE: ${tdee.toFixed(2)} ккал

Ви можете переглянути свій план за допомогою /plan.`);
});

// Запуск бота
console.log('Бот запускається...');
bot.start();
