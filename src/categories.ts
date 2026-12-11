// Danh mục cố định. Key = 'nhóm.mục'. Mô tả dùng làm criteria cho Jev.

export const CATEGORIES: Record<string, { label: string; criteria: string }> = {
  'food.breakfast': { label: 'Bữa sáng', criteria: 'Breakfast or morning meal (ăn sáng, phở, bánh mì, xôi)' },
  'food.lunch': { label: 'Bữa trưa', criteria: 'Lunch or midday meal (ăn trưa, cơm trưa)' },
  'food.dinner': { label: 'Bữa tối', criteria: 'Dinner or evening meal (ăn tối, nhậu, lẩu)' },
  'food.coffee': { label: 'Cà phê, đồ uống', criteria: 'Coffee, tea, milk tea, drinks (cafe, trà sữa, nước)' },
  'food.snack': { label: 'Ăn vặt', criteria: 'Snacks, desserts, street snacks (ăn vặt, bánh, kem)' },
  'food.groceries': { label: 'Đi chợ, siêu thị', criteria: 'Groceries and food shopping (đi chợ, siêu thị, rau, thịt)' },
  'transport.fuel': { label: 'Xăng', criteria: 'Fuel for vehicle (xăng, đổ xăng)' },
  'transport.ride': { label: 'Grab, taxi, xe', criteria: 'Ride hailing, taxi, bus, train, flight (Grab, Be, taxi, vé xe)' },
  'transport.parking': { label: 'Gửi xe', criteria: 'Parking fees (gửi xe, vé xe tháng)' },
  'transport.repair': { label: 'Sửa xe', criteria: 'Vehicle repair and maintenance (sửa xe, thay nhớt, rửa xe)' },
  'housing.rent': { label: 'Tiền nhà', criteria: 'Rent (tiền nhà, thuê phòng)' },
  'housing.repair': { label: 'Sửa nhà', criteria: 'Home repair and furniture (sửa nhà, đồ nội thất)' },
  'utilities.electricity': { label: 'Điện', criteria: 'Electricity bill (tiền điện)' },
  'utilities.water': { label: 'Nước', criteria: 'Water bill (tiền nước)' },
  'utilities.internet': { label: 'Internet', criteria: 'Internet, wifi, TV subscription (mạng, wifi)' },
  'utilities.phone': { label: 'Điện thoại', criteria: 'Mobile phone top-up or plan (nạp tiền điện thoại, cước)' },
  'shopping.clothing': { label: 'Quần áo', criteria: 'Clothes, shoes, accessories (áo, quần, giày)' },
  'shopping.electronics': { label: 'Đồ điện tử', criteria: 'Electronics and gadgets (điện thoại, tai nghe, laptop)' },
  'shopping.household': { label: 'Đồ gia dụng', criteria: 'Household goods and supplies (đồ dùng nhà, bột giặt)' },
  'entertainment.movies': { label: 'Phim, sự kiện', criteria: 'Movies, concerts, events (xem phim, vé)' },
  'entertainment.games': { label: 'Game, ứng dụng', criteria: 'Games, apps, streaming subscriptions (game, Netflix, Spotify)' },
  'entertainment.travel': { label: 'Du lịch', criteria: 'Travel, hotels, trips (du lịch, khách sạn)' },
  'health.medicine': { label: 'Thuốc', criteria: 'Medicine and pharmacy (thuốc, nhà thuốc)' },
  'health.medical': { label: 'Khám bệnh', criteria: 'Doctor, hospital, dental, insurance (khám, bệnh viện, nha khoa)' },
  'education.courses': { label: 'Khóa học', criteria: 'Courses, tuition, classes (học phí, khóa học)' },
  'education.books': { label: 'Sách', criteria: 'Books and learning materials (sách, tài liệu)' },
  'personal.haircut': { label: 'Cắt tóc, làm đẹp', criteria: 'Haircut, beauty, personal care (cắt tóc, gội đầu, spa)' },
  'personal.gift': { label: 'Quà tặng', criteria: 'Gifts, donations, weddings (quà, mừng cưới, từ thiện)' },
  'personal.other': { label: 'Cá nhân khác', criteria: 'Other personal spending' },
  'income.salary': { label: 'Lương', criteria: 'Salary or wage received (lương, được trả lương)' },
  'income.freelance': { label: 'Freelance', criteria: 'Freelance or side job income received (làm thêm, dự án)' },
  'income.other': { label: 'Thu khác', criteria: 'Other money received (thưởng, được cho, hoàn tiền, bán đồ)' },
  'investment.crypto': { label: 'Crypto', criteria: 'Buying crypto (mua coin, crypto)' },
  'investment.stocks': { label: 'Chứng khoán', criteria: 'Buying stocks or funds (mua cổ phiếu, chứng chỉ quỹ)' },
  'investment.savings': { label: 'Tiết kiệm', criteria: 'Savings deposit or gold (gửi tiết kiệm, mua vàng)' },
  'other.uncategorized': { label: 'Khác', criteria: 'Cannot be classified into any other category' },
};

export const GROUPS: Record<string, string> = {
  food: 'Ăn uống', transport: 'Di chuyển', housing: 'Nhà ở', utilities: 'Tiện ích',
  shopping: 'Mua sắm', entertainment: 'Giải trí', health: 'Sức khỏe', education: 'Học tập',
  personal: 'Cá nhân', income: 'Thu nhập', investment: 'Đầu tư', other: 'Khác',
};

export const isCategory = (k: unknown): k is string => typeof k === 'string' && k in CATEGORIES;
export const groupOf = (k: string) => k.split('.')[0];
export const typeOf = (k: string | null) => (k && groupOf(k) === 'income' ? 'income' : 'expense');
export const labelOf = (k: string | null) =>
  k && isCategory(k) ? `${GROUPS[groupOf(k)]} · ${CATEGORIES[k].label}` : 'Chưa có danh mục';
