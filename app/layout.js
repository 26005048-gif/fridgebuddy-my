import './globals.css';

export const metadata = {
  title: 'FridgeBuddy MY – Smart Meal & Expiry Saver',
  description:
    'Track fridge expiry, cook Malaysian meals with what you have, and reduce food waste — built for Malaysian students and families.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="bg-stone-50 min-h-screen text-gray-800">{children}</body>
    </html>
  );
}
