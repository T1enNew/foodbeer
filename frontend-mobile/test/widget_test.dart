import 'package:flutter_test/flutter_test.dart';
import 'package:foodbeer_mobile/main.dart';

void main() {
  testWidgets('FoodBeer app renders login screen', (WidgetTester tester) async {
    await tester.pumpWidget(const FoodBeerApp());
    expect(find.text('FoodBeer App Nội Bộ'), findsOneWidget);
  });
}
