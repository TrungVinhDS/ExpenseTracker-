// Fixed categories. Key = 'group.item'. criteria is sent to Jev.

export const CATEGORIES: Record<string, { label: string; criteria: string }> = {
  'food.breakfast': { label: 'Breakfast', criteria: 'Breakfast or morning meal (ăn sáng, phở, bánh mì, xôi)' },
  'food.lunch': { label: 'Lunch', criteria: 'Lunch or midday meal (ăn trưa, cơm trưa)' },
  'food.dinner': { label: 'Dinner', criteria: 'Dinner or evening meal, not a drinking party (ăn tối, cơm tối)' },
  'food.party': { label: 'Party & drinks', criteria: 'Drinking or eating out with friends, beer, alcohol, parties (nhậu, bia, rượu, tiệc, liên hoan, sinh nhật)' },
  'food.coffee': { label: 'Coffee & drinks', criteria: 'Coffee, tea, milk tea, soft drinks, no alcohol (cafe, trà sữa, nước ngọt)' },
  'food.snack': { label: 'Snacks', criteria: 'Snacks, desserts, street snacks (ăn vặt, bánh, kem)' },
  'food.groceries': { label: 'Groceries', criteria: 'Groceries and food shopping (đi chợ, siêu thị, rau, thịt)' },
  'transport.fuel': { label: 'Fuel', criteria: 'Fuel for vehicle (xăng, đổ xăng)' },
  'transport.ride': { label: 'Grab & taxi', criteria: 'Ride hailing, taxi, bus, train, flight (Grab, Be, taxi, vé xe)' },
  'transport.parking': { label: 'Parking', criteria: 'Parking fees (gửi xe, vé xe tháng)' },
  'transport.repair': { label: 'Vehicle repair', criteria: 'Vehicle repair and maintenance (sửa xe, thay nhớt, rửa xe)' },
  'housing.rent': { label: 'Rent', criteria: 'Rent (tiền nhà, thuê phòng)' },
  'housing.repair': { label: 'Home repair', criteria: 'Home repair and furniture (sửa nhà, đồ nội thất)' },
  'utilities.electricity': { label: 'Electricity', criteria: 'Electricity bill (tiền điện)' },
  'utilities.water': { label: 'Water', criteria: 'Water bill (tiền nước)' },
  'utilities.internet': { label: 'Internet', criteria: 'Internet, wifi, TV subscription (mạng, wifi)' },
  'utilities.phone': { label: 'Phone', criteria: 'Mobile phone top-up or plan (nạp tiền điện thoại, cước)' },
  'shopping.clothing': { label: 'Clothes', criteria: 'Clothes, shoes, accessories (áo, quần, giày)' },
  'shopping.electronics': { label: 'Electronics', criteria: 'Electronics and gadgets (điện thoại, tai nghe, laptop)' },
  'shopping.household': { label: 'Household', criteria: 'Household goods and supplies (đồ dùng nhà, bột giặt)' },
  'entertainment.movies': { label: 'Movies & events', criteria: 'Movies, concerts, events (xem phim, vé)' },
  'entertainment.games': { label: 'Games & apps', criteria: 'Games, apps, streaming subscriptions (game, Netflix, Spotify)' },
  'entertainment.travel': { label: 'Travel', criteria: 'Travel, hotels, trips (du lịch, khách sạn)' },
  'health.medicine': { label: 'Medicine', criteria: 'Medicine and pharmacy (thuốc, nhà thuốc)' },
  'health.medical': { label: 'Doctor', criteria: 'Doctor, hospital, dental, insurance (khám, bệnh viện, nha khoa)' },
  'education.courses': { label: 'Courses', criteria: 'Courses, tuition, classes (học phí, khóa học)' },
  'education.books': { label: 'Books', criteria: 'Books and learning materials (sách, tài liệu)' },
  'personal.haircut': { label: 'Haircut & beauty', criteria: 'Haircut, beauty, personal care (cắt tóc, gội đầu, spa)' },
  'personal.gift': { label: 'Gifts', criteria: 'Gifts, donations, weddings (quà, mừng cưới, từ thiện)' },
  'personal.other': { label: 'Other personal', criteria: 'Other personal spending' },
  'income.salary': { label: 'Salary', criteria: 'Monthly salary or wage from the main job (lương, nhận lương, được trả lương, lương tháng)' },
  'income.freelance': { label: 'Freelance', criteria: 'Money received for freelance tasks, side jobs or client projects (task freelance, nhận tiền task, làm thêm, dự án, khách trả, khách chuyển)' },
  'income.other': { label: 'Other income', criteria: 'Other money received that is not salary or freelance: bonus, gift money, refund, selling things (thưởng, được cho, hoàn tiền, bán đồ)' },
  'investment.crypto': { label: 'Crypto', criteria: 'Buying crypto (mua coin, crypto)' },
  'investment.stocks': { label: 'Stocks', criteria: 'Buying stocks or funds (mua cổ phiếu, chứng chỉ quỹ)' },
  'investment.savings': { label: 'Savings', criteria: 'Savings deposit or gold (gửi tiết kiệm, mua vàng)' },
  'other.uncategorized': { label: 'Other', criteria: 'Cannot be classified into any other category' },
};

export const GROUPS: Record<string, string> = {
  food: 'Food', transport: 'Transport', housing: 'Home', utilities: 'Bills',
  shopping: 'Shopping', entertainment: 'Fun', health: 'Health', education: 'Learning',
  personal: 'Personal', income: 'Income', investment: 'Investing', other: 'Other',
};

export const isCategory = (k: unknown): k is string => typeof k === 'string' && k in CATEGORIES;
export const groupOf = (k: string) => k.split('.')[0];
export const typeOf = (k: string | null) => (k && groupOf(k) === 'income' ? 'income' : 'expense');
/** Report line name: Food is split by meal, other groups stay whole. */
export const reportLabel = (k: string) => GROUPS[k] ?? CATEGORIES[k]?.label ?? k;

export const labelOf = (k: string | null) =>
  k && isCategory(k) ? `${GROUPS[groupOf(k)]} · ${CATEGORIES[k].label}` : 'No category';
