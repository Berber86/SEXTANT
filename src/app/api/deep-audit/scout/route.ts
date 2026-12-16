import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SPHERES, type SphereId } from '@/lib/assessment';
import { persistDeepAudit } from '@/lib/persist';

export const runtime='nodejs';
const sphereSchema=z.enum(SPHERES.map(item=>item.id) as [SphereId,...SphereId[]]);
const historySchema=z.array(z.object({question:z.string().max(240),answer:z.string().trim().min(1).max(800)})).length(3);
const requestSchema=z.object({sessionStep:z.literal('Step 4'),history:historySchema,strongSphere:sphereSchema,weakSphere:sphereSchema,strongScore:z.number().min(1).max(10),weakScore:z.number().min(1).max(10),strongSummary:z.string().max(240),frictionQuote:z.string().max(300),userId:z.string().uuid().optional()});
const actionFor:Record<SphereId,string>={
  IMAGE_PRESENCE:'Расположи стопы устойчиво на полу и расправь плечи на 15 секунд.',
  HEALTH_PREVENTION:'Спокойно сделай один мягкий круг плечами и выдохни.',
  INCOME_FLOW:'На 15 секунд отложи телефон и расслабь кисти рук.',
  CAPITAL_SAVINGS:'Посмотри на свои ладони и спокойно разожми пальцы.',
  DIGITAL_FOCUS:'Положи телефон экраном вниз и оставь его так ровно 15 секунд.',
  SPACE_ORDER:'Поставь один предмет рядом с собой на его обычное место.',
  PLAY_SPONTANEITY:'Возьми лист и спокойно рисуй на нём любые линии 15 секунд.',
  CRAFT_MASTERY:'Потянись руками вперед, затем отпусти напряжение в кистях.',
  SOCIAL_STATUS:'Сядь или встань устойчиво, сохраняя удобное положение 15 секунд.',
  COUPLE_INTIMACY:'Поставь обе стопы на пол и сделай один спокойный выдох.',
  EROS_PASSION:'Сделай удобное мягкое движение плечами и расслабь челюсть.',
  STRESS_RESILIENCE:'Поставь обе стопы на пол, один раз медленно выдохни и расслабь плечи.',
  TRIBE_ALLIES:'Положи ладони на колени и спокойно посиди в удобном положении.',
  SOLITUDE_DEPTH:'Сними наушники, положи телефон экраном вниз и побудь в тишине 15 секунд.',
  PERSONAL_VECTOR:'Возьми один предмет рядом и положи его в удобное для себя место.',
  BOUNDARIES_NO:'На 15 секунд отведи взгляд от экрана и расслабь плечи.',
  DIALOGUE_HONESTY:'Сделай один спокойный выдох и разожми кисти рук.',
  AUDACITY_RISK:'Выпрями спину в удобном положении и побудь так 15 секунд.',
  INTELLECTUAL_HUNGER:'На 15 секунд переведи взгляд на предмет рядом и рассмотри его форму.',
  SELF_COMPASSION:'Положи ладонь на грудь или живот, если это удобно, и спокойно выдохни.',
  NUTRITION_RELATIONSHIP:'Сделай глоток воды, если вода уже рядом.',
  VITAL_ENERGY:'Мягко потянись вверх в удобном диапазоне движения.',
  REST_DECOMPRESSION:'Опусти плечи, расслабь челюсть и сделай спокойный выдох.',
  SOCIAL_MAGNETISM:'Посмотри вокруг и выбери взглядом один предмет, который тебе приятен.',
};

export async function POST(request:Request){
  try{
    const body=requestSchema.parse(await request.json());
    if(body.strongSphere===body.weakSphere)return NextResponse.json({error:'Сильная и слабая сферы должны различаться.'},{status:400});
    const action={action:actionFor[body.weakSphere],durationSeconds:15};
    const summaries:Partial<Record<SphereId,string>>={
      [body.strongSphere]:`Опора: «${body.strongSummary}»`,
      [body.weakSphere]:`Трение: «${body.frictionQuote}»`,
    };
    const persisted=await persistDeepAudit({userId:body.userId,summaries,result:{strengthSphere:body.strongSphere,weakSphere:body.weakSphere,strongScore:body.strongScore,weakScore:body.weakScore,...summaries,history:body.history,microAction:action}});
    return NextResponse.json({...action,fallbackUsed:false,persisted});
  }catch(error){
    return NextResponse.json({error:error instanceof z.ZodError?'Проверьте шаг аудита и сохранённые ответы.':'Не удалось подготовить короткое действие.'},{status:400});
  }
}
