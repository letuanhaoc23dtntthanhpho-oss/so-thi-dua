// Catalog Nội dung chấm theo Quy chế thi đua 2026 (docs/reference/quy-che-thi-dua-2026-trich.txt).
// Dùng chung cho seed-demo (đầy đủ) và seed-e2e (gọn).
import type { PrismaClient } from '../lib/prisma'

export type LevelSpec = { code?: string; description: string; points: number; unit?: string }
export type CriterionSpec = { name: string; maxScore: number; levels: LevelSpec[] }
export type CategorySpec = {
  key: 'noivu' | 'khuvuc' | 'nenep' | 'laodong'
  name: string
  targetKind: 'CLASS' | 'CUSTOM'
  criteria: CriterionSpec[]
}

const L = (description: string, points: number, unit?: string, code?: string): LevelSpec => ({
  description,
  points,
  ...(unit ? { unit } : {}),
  ...(code ? { code } : {})
})

const noiVu: CategorySpec = {
  key: 'noivu',
  name: 'Nội vụ',
  targetKind: 'CUSTOM',
  criteria: [
    {
      name: 'Vệ sinh sạch sẽ',
      maxScore: 10,
      levels: [
        L(
          'Còn bẩn: bụi bẩn, vết bẩn nhẹ, phạm vi nhỏ, khắc phục nhanh; phòng có mùi hôi nhẹ',
          0.25,
          'lỗi',
          'V1'
        ),
        L(
          'Bẩn rõ ràng, dễ nhận thấy, cần vệ sinh để khắc phục; phòng có mùi hôi rõ ràng',
          1,
          'lỗi',
          'V2'
        ),
        L(
          'Nghiêm trọng: rất bẩn, bẩn kéo dài, có nguy cơ ảnh hưởng sức khỏe; mùi hôi nặng',
          3,
          'lỗi',
          'V3'
        ),
        L('Hót rác, giỏ/thùng rác, cây lau, chổi để không đúng vị trí quy định (khu vệ sinh)', 0.5),
        L('Tấm chắn thoát sàn không đặt đúng vị trí, không bảo đảm chắn rác', 2),
        L('Không thực hiện phân loại rác', 2)
      ]
    },
    {
      name: 'Gọn gàng, ngăn nắp, chăm sóc cảnh quan và sử dụng không gian đúng quy định',
      maxScore: 10,
      levels: [
        L('Giường ngủ, giường để đồ chung chưa gọn gàng, ngăn nắp', 0.5, 'giường'),
        L('Tủ cá nhân: đồ dùng trong ngăn tủ chưa gọn gàng, ngăn nắp', 0.5, 'ngăn'),
        L('Giày dép để trên sàn hoặc xếp trên giá chưa gọn gàng, ngay ngắn', 0.5),
        L('Để rác tái chế không gọn gàng', 0.5),
        L('Quần áo phơi, mặc dở, chưa giặt không đặt đúng quy định', 0.5, 'lỗi'),
        L('Thiết bị, vật dụng tại khu ngủ nghỉ hoặc khu vệ sinh chưa gọn gàng', 0.5, 'khu vực'),
        L(
          'Sử dụng vị trí, thiết bị không đúng công năng (treo quần áo trên cọc màn, thành giường...)',
          0.5,
          'khu vực'
        ),
        L('Cây xanh trong phòng khô, héo, cỏ mọc không nhổ, tưới làm bẩn xung quanh', 0.5, 'chậu')
      ]
    },
    {
      name: 'Tiết kiệm điện, nước, thức ăn và bảo quản, sử dụng tài sản chung',
      maxScore: 10,
      levels: [
        L('Mượn dụng cụ nhà ăn về phòng nhưng không trả ngay sau khi sử dụng', 0.5, 'lỗi'),
        L('Không rút thiết bị sạc khi ra khỏi phòng', 0.25, 'lỗi'),
        L('Bật đèn, quạt khi không có người; để nước chảy khi không sử dụng', 1, 'lỗi'),
        L('Thiết bị, tài sản hư hỏng hoặc làm hỏng, vỡ nhưng không báo cáo kịp thời', 2),
        L('Úp mì tôm, ăn món có mùi gây ảnh hưởng vệ sinh, sinh hoạt trong phòng', 3, 'lần'),
        L('Bỏ thức ăn thừa vào thùng rác, không thu gom đúng quy định', 3, 'lần'),
        L('Có dụng cụ đun nấu trong phòng; tự ý đấu nối hoặc sử dụng điện trái quy định', 3)
      ]
    },
    {
      name: 'Thực hiện quy định về sinh hoạt, giờ giấc và quản lý phòng',
      maxScore: 10,
      levels: [
        L(
          'Nghỉ trưa hoặc sau 22h30 nói chuyện, đi lại, sang phòng khác gây ảnh hưởng trật tự',
          1,
          'HS'
        ),
        L(
          'Phòng không duy trì trật tự sau 22h30 hoặc giờ nghỉ trưa dù đã được nhắc nhở nhiều lần',
          3,
          'lần'
        ),
        L('Không báo cáo sĩ số phòng theo quy định', 1, 'phòng'),
        L('HS không ngủ đúng phòng hoặc tự ý ra ngoài trường, trưởng phòng báo cáo ngay', 2, 'lỗi'),
        L(
          'HS không ngủ đúng phòng hoặc tự ý ra ngoài trường, lớp không nắm được hoặc không báo cáo',
          5,
          'HS'
        ),
        L('Học sinh không nộp điện thoại theo quy định', 1, 'HS'),
        L(
          'Phòng thiếu nội dung bắt buộc: lịch trực, danh sách HS, nội quy, biển tên',
          0.25,
          'nội dung'
        )
      ]
    }
  ]
}

const khuVuc: CategorySpec = {
  key: 'khuvuc',
  name: 'Vệ sinh khu vực',
  targetKind: 'CUSTOM',
  criteria: [
    {
      name: 'Vệ sinh khu vực',
      maxScore: 10,
      levels: [
        L('Thực hiện vệ sinh khu vực vào thời điểm cờ đỏ kiểm tra', 2),
        L('Vệ sinh chưa đảm bảo mức nhẹ: dưới 10% diện tích được phân công', 1),
        L('Chưa đảm bảo từ 10% đến 50% diện tích; vườn rau nhiều cỏ, không chăm sóc', 3),
        L('Chưa đảm bảo trên 50% diện tích hoặc vệ sinh qua loa, không sạch', 5),
        L('Không thực hiện vệ sinh toàn bộ khu vực được phân công do nguyên nhân chủ quan', 10),
        L('Không nhổ cỏ bồn hoa theo quy định vào Thứ Bảy xanh hằng tuần', 2, 'tuần'),
        L('Đổ rác của lớp trực tuần: còn sót thùng rác chưa đổ', 0.25, 'thùng'),
        L('Không thực hiện đúng nhiệm vụ đổ rác; thùng rác bẩn, rác tái chế lẫn rác khác', 2, 'lỗi')
      ]
    }
  ]
}

const neNep: CategorySpec = {
  key: 'nenep',
  name: 'Nền nếp',
  targetKind: 'CLASS',
  criteria: [
    {
      name: 'Thực hiện 15 phút đầu giờ',
      maxScore: 10,
      levels: [
        L('Học sinh lên lớp muộn dưới 5 phút', 0.25, 'HS'),
        L('Học sinh lên lớp muộn từ 5 phút trở lên', 0.5, 'HS'),
        L('Học sinh vắng, ốm thông thường (có xác nhận y tế hoặc GVTB)', 0.25, 'HS'),
        L('Học sinh vắng có lý do khác nhưng không được miễn trừ', 0.5, 'HS'),
        L('Học sinh vắng không phép', 2, 'HS'),
        L('Không đeo thẻ học sinh hoặc khăn quàng; trang phục không đúng quy định', 0.25, 'HS'),
        L('Nói chuyện với nhau ảnh hưởng tới trật tự của lớp', 0.25, 'HS/lần'),
        L('Làm việc riêng; ngủ, nằm gục; đi lại tự do hoặc ngồi không đúng vị trí', 0.25, 'HS/lần'),
        L('Từ 05 học sinh trở lên đồng thời vi phạm một hoặc nhiều hành vi mất trật tự', 1, 'lần'),
        L('Lớp không thực hiện hát đầu giờ theo quy định', 1),
        L('Mang bữa sáng lên lớp hoặc hành lang để ăn', 0.5, 'HS'),
        L(
          'Vệ sinh chưa đảm bảo mức nhẹ: còn bụi, vết bẩn nhỏ; thùng rác đầy chưa đổ',
          0.25,
          'lỗi',
          'V1'
        ),
        L('Vệ sinh chưa đảm bảo mức bẩn rõ ràng, dễ nhận thấy', 0.5, 'lỗi', 'V2'),
        L('Vệ sinh mức rất bẩn, bẩn kéo dài, ảnh hưởng sức khỏe', 2, 'lỗi', 'V3'),
        L('Đồ dùng, thiết bị chưa sắp xếp gọn gàng, đặt đúng vị trí', 0.5, 'lỗi'),
        L('Không chăm sóc cây xanh; không bảo đảm tối thiểu 3 chậu cây', 0.5, 'lỗi'),
        L('Thùng rác tái chế bị lẫn rác khác', 1),
        L('Không vệ sinh lớp hoặc lớp mất trật tự nghiêm trọng, ảnh hưởng rõ rệt', 5, 'lỗi')
      ]
    },
    {
      name: 'Thể dục đầu giờ/giữa giờ',
      maxScore: 10,
      levels: [
        L(
          'Tập trung muộn dưới 3 phút; trang phục, giày dép sai quy định; nghỉ có lý do nhưng không miễn trừ',
          0.25,
          'HS/lỗi'
        ),
        L('Tập trung muộn từ 3 phút trở lên', 0.5, 'HS'),
        L(
          '01 HS bỏ thể dục giữa giờ; báo cáo sai sĩ số; xếp hàng chưa thẳng; lớp trực đánh trống muộn; quên tắt đèn, quạt',
          1,
          'lỗi'
        ),
        L('Động tác chưa đúng kỹ thuật hoặc chưa đầy đủ: 01 HS', 0.5),
        L('Động tác chưa đúng kỹ thuật hoặc chưa đầy đủ: 02–05 HS', 1),
        L('Động tác chưa đúng kỹ thuật hoặc chưa đầy đủ: trên 05 HS', 3),
        L('Động tác chưa đúng kỹ thuật hoặc chưa đầy đủ: cả lớp', 5),
        L('Không nghiêm túc, không chấp hành khi tập: 01 HS', 1),
        L('Không nghiêm túc, không chấp hành khi tập: 02–05 HS', 2),
        L('Không nghiêm túc, không chấp hành khi tập: trên 05 HS', 5),
        L('Không nghiêm túc, không chấp hành khi tập: cả lớp', 10),
        L('Cả lớp bỏ thể dục giữa giờ không lý do; lớp trực tuần không đánh trống TDGG', 10, 'lần')
      ]
    },
    {
      name: 'Thực hiện nội quy nhà ăn',
      maxScore: 10,
      levels: [
        L('Mang đồ ăn về phòng khi chưa được phép; ăn không đúng giờ quy định', 0.25, 'HS'),
        L('Bàn ăn chưa hoàn thành vệ sinh dụng cụ ăn trước 6h45', 0.25, 'bàn'),
        L(
          'Bàn ăn chưa thu dọn, lau sạch; dụng cụ chưa rửa sạch; ghế chưa xếp; nền chưa sạch',
          1,
          'bàn/lỗi'
        ),
        L(
          'Tự ý lấy thức ăn, dụng cụ của người khác; mất trật tự; bỏ thức ăn thừa sai nơi quy định',
          3,
          'lỗi'
        ),
        L('Không hoàn thành vệ sinh nền khu vực ăn sau 45 phút kể từ khi bắt đầu bữa ăn', 2, 'lần'),
        L('Đến 12h30 (bữa trưa) hoặc 18h30 (bữa tối) lớp vẫn chưa vệ sinh khu vực ăn', 5, 'lần'),
        L(
          'Lớp trực tuần không chủ động kiểm tra, vệ sinh lại khu vực ăn trước giờ bàn giao',
          3,
          'lần'
        ),
        L('Lớp trực tuần không vệ sinh sạch, sắp xếp gọn gàng dụng cụ vệ sinh', 2, 'lần')
      ]
    },
    {
      name: 'Ra vào trường và sinh hoạt tập trung',
      maxScore: 10,
      levels: [
        L(
          'Ra ngoài, về trường sai giờ hẹn nhưng có lý do chính đáng, GVCN thông tin kịp thời',
          0.5,
          'HS'
        ),
        L('Về sai giờ hẹn không lý do; mượn thẻ người khác; ra ngoài quá số lần quy định', 5, 'HS'),
        L('Sinh hoạt tập trung: trang phục không đúng quy định; ngồi không ngay ngắn', 0.25, 'HS'),
        L('Sinh hoạt tập trung: dùng điện thoại; nói chuyện sau khi nhắc nhở; để rác', 1, 'HS'),
        L('Lớp tập trung muộn; ổn định hàng chậm, phải nhắc nhở từ 02 lần trở lên', 2, 'lớp')
      ]
    }
  ]
}

const laoDong: CategorySpec = {
  key: 'laodong',
  name: 'Lao động',
  targetKind: 'CUSTOM',
  criteria: [
    {
      name: 'Chăm sóc vườn rau, bồn hoa',
      maxScore: 10,
      levels: [
        L('Không nhổ cỏ bồn hoa theo quy định vào Thứ Bảy xanh hằng tuần', 2, 'tuần'),
        L('Vườn rau nhiều cỏ, không được chăm sóc', 3),
        L('Sau thu hoạch quá 10 ngày không trồng rau trở lại mà không có lý do chính đáng', 3),
        L('Không thực hiện chăm sóc khu vực được phân công do nguyên nhân chủ quan', 10)
      ]
    }
  ]
}

export const FULL_CATALOG: CategorySpec[] = [noiVu, khuVuc, neNep, laoDong]
/** Bản gọn cho e2e: đủ Nền nếp (CLASS), Nội vụ, Vệ sinh khu vực (CUSTOM). */
export const E2E_CATALOG: CategorySpec[] = [
  { ...neNep, criteria: neNep.criteria.slice(0, 2).map(trim) },
  { ...noiVu, criteria: noiVu.criteria.slice(0, 2).map(trim) },
  { ...khuVuc, criteria: khuVuc.criteria.map(trim) }
]
function trim(c: CriterionSpec): CriterionSpec {
  return { ...c, levels: c.levels.slice(0, 4) }
}

export type CreatedCategory = {
  key: CategorySpec['key']
  id: string
  name: string
  targetKind: 'CLASS' | 'CUSTOM'
  criteria: Array<{
    id: string
    name: string
    maxScore: number
    levels: Array<{
      id: string
      code: string | null
      description: string
      points: number
      unit: string | null
    }>
  }>
}

/** Ghi catalog vào DB; trả về id đã tạo để seed phiếu chấm. */
export async function createCatalog(
  prisma: PrismaClient,
  catalog: CategorySpec[]
): Promise<CreatedCategory[]> {
  const out: CreatedCategory[] = []
  for (const [ci, cat] of catalog.entries()) {
    const c = await prisma.scoringCategory.create({
      data: { name: cat.name, targetKind: cat.targetKind, sortOrder: ci }
    })
    const created: CreatedCategory = {
      key: cat.key,
      id: c.id,
      name: cat.name,
      targetKind: cat.targetKind,
      criteria: []
    }
    for (const [i, cr] of cat.criteria.entries()) {
      const row = await prisma.criterion.create({
        data: {
          categoryId: c.id,
          name: cr.name,
          maxScore: cr.maxScore,
          sortOrder: i,
          levels: {
            create: cr.levels.map((l, j) => ({
              code: l.code ?? null,
              description: l.description,
              points: l.points,
              unit: l.unit ?? null,
              sortOrder: j
            }))
          }
        },
        include: { levels: { orderBy: { sortOrder: 'asc' } } }
      })
      created.criteria.push({
        id: row.id,
        name: row.name,
        maxScore: cr.maxScore,
        levels: row.levels.map((l) => ({
          id: l.id,
          code: l.code,
          description: l.description,
          points: l.points.toNumber(),
          unit: l.unit
        }))
      })
    }
    out.push(created)
  }
  return out
}
