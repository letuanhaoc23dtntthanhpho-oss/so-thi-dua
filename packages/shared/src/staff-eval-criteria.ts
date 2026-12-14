import {
  round2,
  staffEvalRank,
  taskRatios,
  workScore,
  type ManagerRatios,
  type StaffEvalFormula,
  type StaffEvalTaskInput
} from './staff-eval'
import type { StaffEvalStageData, StaffEvalTotals } from './schemas/staff-eval'

// Mẫu 01 (Phụ lục II) của Quy định đánh giá, xếp loại: tiêu chí chung 30 điểm.

export type StaffEvalCriterionKey =
  'I.1' | 'I.2' | 'II.1' | 'II.2' | 'II.3' | 'II.4' | 'III.1' | 'III.2' | 'III.3' | 'III.4'

export type StaffEvalCriterionDef = {
  key: StaffEvalCriterionKey
  group: 'I' | 'II' | 'III'
  label: string
  max: number
  /** Đúng 5 mức, thứ tự 1 (cao nhất) … 5 (thấp nhất). */
  levels: readonly { text: string; min: number; max: number }[]
}

export const COMMON_GROUPS: Record<'I' | 'II' | 'III', { label: string; max: number }> = {
  I: {
    label:
      'Phẩm chất chính trị, phẩm chất đạo đức, văn hóa thực thi công vụ, nhiệm vụ và ý thức kỷ luật, kỷ cương trong thực thi công vụ, nhiệm vụ',
    max: 10
  },
  II: {
    label:
      'Năng lực chuyên môn, nghiệp vụ theo yêu cầu của vị trí việc làm; khả năng đáp ứng yêu cầu thực thi nhiệm vụ được giao; tinh thần trách nhiệm trong thực thi công vụ, nhiệm vụ; thái độ phục vụ người dân, doanh nghiệp và khả năng phối hợp với đồng nghiệp',
    max: 10
  },
  III: {
    label:
      'Năng lực đổi mới, sáng tạo, dám nghĩ, dám làm, dám chịu trách nhiệm vì lợi ích chung trong thực thi công vụ, nhiệm vụ',
    max: 10
  }
}

/** Mức có điểm cố định (min === max) hoặc khoảng (mức 5). */
const lv = (text: string, min: number, max = min) => ({ text, min, max })

export const COMMON_CRITERIA: readonly StaffEvalCriterionDef[] = [
  {
    key: 'I.1',
    group: 'I',
    label: 'Phẩm chất chính trị, phẩm chất đạo đức, văn hóa thực thi công vụ, nhiệm vụ',
    max: 5,
    levels: [
      lv(
        'Gương mẫu, chấp hành xuất sắc chủ trương, quy định; có tinh thần trách nhiệm cao, chủ động sáng tạo; hoàn thành xuất sắc nhiệm vụ; được tập thể ghi nhận.',
        5
      ),
      lv(
        'Chấp hành tốt chủ trương, quy định; có phẩm chất đạo đức tốt; thực hiện nhiệm vụ đầy đủ, hiệu quả; tinh thần trách nhiệm tốt.',
        4
      ),
      lv(
        'Chấp hành cơ bản đầy đủ quy định; thực hiện nhiệm vụ đạt yêu cầu; còn hạn chế nhỏ nhưng không ảnh hưởng kết quả chung.',
        3
      ),
      lv(
        'Có vi phạm hoặc bị nhắc nhở trong thực hiện nhiệm vụ; tinh thần trách nhiệm, ý thức kỷ luật còn hạn chế; nhiệm vụ hoàn thành chưa tốt.',
        2
      ),
      lv(
        'Không chấp hành nghiêm chủ trương, quy định; vi phạm đạo đức, kỷ luật hoặc không hoàn thành nhiệm vụ được giao.',
        0
      )
    ]
  },
  {
    key: 'I.2',
    group: 'I',
    label: 'Ý thức kỷ luật, kỷ cương trong thực thi công vụ, nhiệm vụ',
    max: 5,
    levels: [
      lv(
        'Không vi phạm; chấp hành nghiêm giờ giấc, nội quy, quy chế; gương mẫu, có tinh thần trách nhiệm cao; có ảnh hưởng tích cực trong duy trì nền nếp, kỷ luật của đơn vị.',
        5
      ),
      lv(
        'Chấp hành tốt kỷ luật, kỷ cương; thực hiện đầy đủ quy định của cơ quan; có ý thức trách nhiệm, phối hợp tốt trong công việc.',
        4
      ),
      lv(
        'Có vi phạm hoặc thiếu sót nhỏ nhưng khắc phục kịp thời; thực hiện nhiệm vụ cơ bản đúng quy định; bảo đảm tiến độ công việc.',
        3
      ),
      lv(
        'Chấp hành kỷ luật, kỷ cương chưa nghiêm; còn để xảy ra sai sót hoặc bị nhắc nhở trong thực hiện nhiệm vụ.',
        2
      ),
      lv(
        'Bị xử lý kỷ luật hoặc thường xuyên vi phạm nội quy, quy chế; ảnh hưởng đến hoạt động, uy tín của đơn vị',
        0,
        1
      )
    ]
  },
  {
    key: 'II.1',
    group: 'II',
    label: 'Năng lực chuyên môn, nghiệp vụ theo yêu cầu của vị trí việc làm',
    max: 2.5,
    levels: [
      lv(
        'Có năng lực chuyên môn vững vàng; xử lý công việc chính xác, hiệu quả; chủ động, sáng tạo; có sáng kiến hoặc đóng góp tích cực cho chuyên môn của đơn vị',
        2.5
      ),
      lv(
        'Nắm vững chuyên môn; thực hiện công việc đúng quy định, bảo đảm chất lượng và tiến độ; có khả năng phối hợp, hỗ trợ đồng nghiệp.',
        2
      ),
      lv(
        'Đáp ứng yêu cầu vị trí việc làm; thực hiện nhiệm vụ cơ bản đúng quy định; còn sai sót nhỏ nhưng khắc phục kịp thời.',
        1.5
      ),
      lv(
        'Năng lực chuyên môn còn hạn chế; việc thực hiện nhiệm vụ đôi khi cần hướng dẫn, hỗ trợ; hiệu quả công việc chưa cao.',
        1
      ),
      lv(
        'Năng lực chuyên môn chưa đáp ứng yêu cầu vị trí việc làm; thường xuyên sai sót, chậm tiến độ hoặc ảnh hưởng đến chất lượng công việc.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'II.2',
    group: 'II',
    label: 'Khả năng đáp ứng yêu cầu thực thi nhiệm vụ được giao thường xuyên, đột xuất',
    max: 2.5,
    levels: [
      lv(
        'Hoàn thành trên 100% nhiệm vụ được giao; chủ động, trách nhiệm cao; xử lý hiệu quả nhiệm vụ thường xuyên và đột xuất; có đóng góp nâng cao hiệu quả hoạt động của đơn vị.',
        2.5
      ),
      lv(
        'Hoàn thành từ 95% đến 100% nhiệm vụ được giao; thực hiện tốt nhiệm vụ thường xuyên và đột xuất; bảo đảm tiến độ và chất lượng công việc.',
        2
      ),
      lv(
        'Hoàn thành từ 85% đến dưới 95% nhiệm vụ được giao; cơ bản đáp ứng yêu cầu công việc; còn hạn chế nhỏ nhưng không ảnh hưởng nhiều đến kết quả chung',
        1.5
      ),
      lv(
        'Hoàn thành từ 70% đến dưới 85% nhiệm vụ được giao; khả năng đáp ứng nhiệm vụ còn hạn chế; đôi khi chậm tiến độ hoặc cần hỗ trợ.',
        1
      ),
      lv(
        'Hoàn thành dưới 70% nhiệm vụ được giao; không đáp ứng yêu cầu công việc; chậm tiến độ hoặc không hoàn thành nhiệm vụ được giao.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'II.3',
    group: 'II',
    label: 'Tinh thần trách nhiệm trong thực thi công vụ, nhiệm vụ',
    max: 2.5,
    levels: [
      lv(
        'Rất trách nhiệm, tận tụy, chủ động trong công việc; tích cực phối hợp, hỗ trợ đồng nghiệp; được tập thể ghi nhận; góp phần nâng cao hiệu quả hoạt động của đơn vị.',
        2.5
      ),
      lv(
        'Có tinh thần trách nhiệm cao; chủ động thực hiện nhiệm vụ; hoàn thành công việc bảo đảm tiến độ và chất lượng.',
        2
      ),
      lv(
        'Có tinh thần trách nhiệm; thực hiện nhiệm vụ cơ bản đầy đủ, đúng yêu cầu và quy định.',
        1.5
      ),
      lv(
        'Tinh thần trách nhiệm còn hạn chế; việc thực hiện nhiệm vụ đôi khi mang tính đối phó hoặc cần nhắc nhở.',
        1
      ),
      lv(
        'Thiếu tinh thần trách nhiệm; né tránh nhiệm vụ; thiếu chủ động; nhiều lần không hoàn thành công việc, ảnh hưởng đến hoạt động của đơn vị.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'II.4',
    group: 'II',
    label: 'Thái độ phục vụ người dân, doanh nghiệp và khả năng phối hợp với đồng nghiệp',
    max: 2.5,
    levels: [
      lv(
        'Có thái độ phục vụ chuyên nghiệp, tận tình, thân thiện; phối hợp rất tốt với đồng nghiệp; được học sinh, CMHS và đồng nghiệp đánh giá hài lòng từ 95% trở lên; có ảnh hưởng tích cực trong đơn vị.',
        2.5
      ),
      lv(
        'Có thái độ phục vụ đúng mực, lịch sự; phối hợp tốt với đồng nghiệp; tỷ lệ hài lòng đạt từ 90% đến dưới 95%.',
        2
      ),
      lv(
        'Giao tiếp, ứng xử phù hợp; phối hợp cơ bản tốt trong công việc; tỷ lệ hài lòng đạt từ 80% đến dưới 90%.',
        1.5
      ),
      lv(
        'Thái độ phục vụ và phối hợp công việc còn hạn chế; đôi khi thiếu chủ động trong hỗ trợ học sinh, CMHS hoặc đồng nghiệp; tỷ lệ hài lòng đạt từ 70% đến dưới 80%.',
        1
      ),
      lv(
        'Thái độ phục vụ chưa đúng mực; thiếu tinh thần hợp tác; có phản ánh hoặc ảnh hưởng đến hình ảnh của đơn vị; tỷ lệ hài lòng dưới 70%.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'III.1',
    group: 'III',
    label:
      'Có sản phẩm, giải pháp đột phá, sáng tạo đem lại giá trị, hiệu quả thiết thực, tác động tích cực đến kết quả thực hiện nhiệm vụ của cơ quan, tổ chức, đơn vị',
    max: 2.5,
    levels: [
      lv(
        'Có sáng kiến, sản phẩm hoặc giải pháp đột phá được áp dụng hiệu quả; có tính lan tỏa; tạo chuyển biến rõ rệt, tích cực đối với hoạt động của đơn vị.',
        2.5
      ),
      lv(
        'Có sáng kiến hoặc giải pháp cải tiến được áp dụng; mang lại hiệu quả thiết thực trong thực hiện nhiệm vụ.',
        2
      ),
      lv(
        'Có tham gia đề xuất hoặc thực hiện giải pháp cải tiến; góp phần nâng cao hiệu quả công việc ở mức nhất định.',
        1.5
      ),
      lv(
        'Có đề xuất hoặc tham gia cải tiến nhưng hiệu quả chưa rõ; mức độ đóng góp còn hạn chế.',
        1
      ),
      lv(
        'Không có sáng kiến, giải pháp hoặc đóng góp cải tiến; chưa tạo chuyển biến trong thực hiện nhiệm vụ.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'III.2',
    group: 'III',
    label:
      'Sẵn sàng tham gia thực hiện nhiệm vụ chính trị đặc biệt quan trọng, nhiệm vụ có tính chất đột xuất, phức tạp hoặc trong điều kiện khó khăn',
    max: 2.5,
    levels: [
      lv(
        'Rất chủ động, tích cực; xung phong nhận nhiệm vụ khó, phức tạp hoặc đột xuất; hoàn thành hiệu quả nhiệm vụ và có đóng góp tích cực cho đơn vị.',
        2.5
      ),
      lv(
        'Chủ động tham gia thực hiện nhiệm vụ; hoàn thành tốt nhiệm vụ đột xuất, nhiệm vụ trong điều kiện khó khăn.',
        2
      ),
      lv(
        'Sẵn sàng tham gia thực hiện nhiệm vụ được giao; hoàn thành nhiệm vụ cơ bản đúng yêu cầu.',
        1.5
      ),
      lv(
        'Có tham gia thực hiện nhiệm vụ nhưng còn bị động; tinh thần trách nhiệm và mức độ chủ động còn hạn chế.',
        1
      ),
      lv(
        'Không sẵn sàng hoặc không hoàn thành nhiệm vụ được giao; né tránh nhiệm vụ khó hoặc ảnh hưởng đến kết quả thực hiện nhiệm vụ chung của đơn vị.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'III.3',
    group: 'III',
    label:
      'Có tinh thần chịu trách nhiệm trước kết quả công việc; chủ động nhận trách nhiệm khi có sai sót và có biện pháp khắc phục rõ ràng, cụ thể',
    max: 2.5,
    levels: [
      lv(
        'Luôn chủ động chịu trách nhiệm đối với kết quả công việc; kịp thời nhận trách nhiệm khi có sai sót; có giải pháp khắc phục hiệu quả và phòng ngừa tái diễn.',
        2.5
      ),
      lv(
        'Có tinh thần trách nhiệm cao; chủ động nhận trách nhiệm khi có sai sót và thực hiện biện pháp khắc phục hiệu quả.',
        2
      ),
      lv(
        'Có trách nhiệm đối với công việc; khi có sai sót biết nhận trách nhiệm và thực hiện khắc phục theo yêu cầu.',
        1.5
      ),
      lv('Có nhận trách nhiệm nhưng việc khắc phục còn chậm; tinh thần trách nhiệm chưa cao.', 1),
      lv(
        'Thiếu tinh thần trách nhiệm; né tránh hoặc đùn đẩy trách nhiệm khi xảy ra sai sót; không có biện pháp khắc phục phù hợp.',
        0,
        0.5
      )
    ]
  },
  {
    key: 'III.4',
    group: 'III',
    label:
      'Chủ động đưa ra quyết định trong phạm vi thẩm quyền, không né tránh; có tinh thần tiên phong trong thực hiện những nhiệm vụ mới.',
    max: 2.5,
    levels: [
      lv(
        'Rất chủ động, quyết đoán; mạnh dạn đề xuất và triển khai nhiệm vụ mới; tiên phong trong thực hiện nhiệm vụ; góp phần nâng cao hiệu quả hoạt động của đơn vị.',
        2.5
      ),
      lv(
        'Chủ động thực hiện nhiệm vụ; tích cực đưa ra quyết định trong phạm vi thẩm quyền; tham gia hiệu quả các nhiệm vụ mới của đơn vị.',
        2
      ),
      lv(
        'Thực hiện đầy đủ nhiệm vụ theo thẩm quyền; sẵn sàng tham gia nhiệm vụ mới khi được phân công.',
        1.5
      ),
      lv(
        'Tính chủ động còn hạn chế; đôi khi còn e ngại hoặc thiếu quyết đoán trong xử lý công việc và tham gia nhiệm vụ mới.',
        1
      ),
      lv(
        'Né tránh trách nhiệm; thiếu chủ động; không mạnh dạn đưa ra quyết định trong phạm vi thẩm quyền hoặc không tích cực tham gia nhiệm vụ mới.',
        0,
        0.5
      )
    ]
  }
]

// Không dựng Map ở cấp module: lời gọi lúc nạp khiến web phải đưa cả 10 tiêu chí vào gói tải đầu.
const criterionByKey = (key: string) => COMMON_CRITERIA.find((c) => c.key === key)

/** Khóa tồn tại, mức 1..5, điểm nằm trong khoảng của mức và là bội của 0,25. */
export function isValidCriterionScore(key: string, level: number, score: number): boolean {
  const def = criterionByKey(key)
  if (!def || !Number.isInteger(level) || level < 1 || level > 5) return false
  const lvl = def.levels[level - 1]
  if (!lvl || !Number.isFinite(score)) return false
  if (score < lvl.min || score > lvl.max) return false
  return Number.isInteger(score * 4)
}

export type StaffEvalTotalsInput = {
  formula: StaffEvalFormula
  data: StaffEvalStageData
  /** Chỉ việc ASSIGNED. */
  tasks: { id: string; coefficient: number; assigned: number }[]
  /** Quản lý: null = chưa đủ dữ liệu, tạm tính 100 nhưng trả `d: null`. */
  d: number | null
  forcedFail?: boolean
}

export function computeStaffEvalTotals(input: StaffEvalTotalsInput): StaffEvalTotals {
  const { formula, data, tasks, d, forcedFail } = input
  const isManager = formula === 'MANAGER'

  // Mỗi khóa tính một lần (lần cuối); khóa lạ bị bỏ.
  const byKey = new Map<string, number>()
  for (const c of data.criteria) if (criterionByKey(c.key)) byKey.set(c.key, c.score)
  let commonSum = 0
  for (const s of byKey.values()) commonSum += s
  const common = round2(commonSum)

  const results = new Map(data.tasks.map((t) => [t.taskId, t]))
  const inputs: StaffEvalTaskInput[] = tasks.map((t) => {
    const r = results.get(t.id)
    return {
      coefficient: t.coefficient,
      assigned: t.assigned,
      done: r?.done ?? 0,
      quality: {
        l100: r?.q100 ?? 0,
        l75: r?.q75 ?? 0,
        l50: r?.q50 ?? 0,
        l25: r?.q25 ?? 0
      },
      progress: {
        l100: r?.p100 ?? 0,
        l75: r?.p75 ?? 0,
        l50: r?.p50 ?? 0,
        l25: r?.p25 ?? 0
      }
    }
  })

  const ratios = taskRatios(inputs)
  const dOut = isManager ? d : null
  if (!ratios) {
    return { common, work: null, total: null, a: null, b: null, c: null, d: dOut, rank: null }
  }
  const manager: ManagerRatios | undefined = isManager
    ? { d: d ?? 100, org: data.orgPct ?? 100, unity: data.unityPct ?? 100 }
    : undefined
  const work = workScore(ratios, manager)
  const total = round2(common + work)
  return {
    common,
    work,
    total,
    a: round2(ratios.a),
    b: round2(ratios.b),
    c: round2(ratios.c),
    d: dOut,
    rank: staffEvalRank(total, forcedFail ?? false)
  }
}

/** Những gì còn thiếu trước khi nộp. `manager`: đ (`org`) và e (`unity`). */
export function missingForSubmit(
  formula: StaffEvalFormula,
  data: StaffEvalStageData,
  assignedTaskIds: readonly string[]
): { criteria: string[]; tasks: string[]; manager: ('org' | 'unity')[] } {
  const have = new Set(data.criteria.map((c) => c.key))
  const done = new Set(data.tasks.map((t) => t.taskId))
  const manager: ('org' | 'unity')[] = []
  if (formula === 'MANAGER') {
    if (data.orgPct == null) manager.push('org')
    if (data.unityPct == null) manager.push('unity')
  }
  return {
    criteria: COMMON_CRITERIA.filter((c) => !have.has(c.key)).map((c) => c.key),
    tasks: assignedTaskIds.filter((id) => !done.has(id)),
    manager
  }
}
