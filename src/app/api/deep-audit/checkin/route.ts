import { NextResponse } from 'next/server';
import { z } from 'zod';
import { persistScoutCheckIn } from '@/lib/persist';
export const runtime='nodejs';
const checkInSchema=z.object({userId:z.string().uuid().optional(),outcome:z.enum(['done','skipped']),note:z.string().trim().min(1).max(140),action:z.string().min(1).max(240),durationSeconds:z.number().int().min(5).max(15)});
export async function POST(request:Request){
  try{
    const body=checkInSchema.parse(await request.json());
    const persisted=await persistScoutCheckIn(body);
    return NextResponse.json({reply:body.outcome==='done'?'Зафиксировал. Это факт этой попытки, без оценки.':'Записал. Сегодня не сделал — это тоже факт, без ярлыков.',persisted});
  }catch{
    return NextResponse.json({error:'Нужны статус попытки и короткая заметка до 140 символов.'},{status:400});
  }
}
