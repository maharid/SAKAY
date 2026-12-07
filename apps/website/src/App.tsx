import Footer from './components/navigation/Footer';
import Header from './components/navigation/Header';
import { useParallaxLayers } from './hooks/useParallaxLayers';
import { useReveal } from './hooks/useReveal';
import Benefits from './sections/Benefits';
import Contact from './sections/Contact';
import Features from './sections/Features';
import Hero from './sections/Hero';
import HowItWorks from './sections/HowItWorks';
import OpenSakay from './sections/OpenSakay';
import Platform from './sections/Platform';
import Problem from './sections/Problem';
import Status from './sections/Status';
import Strip from './sections/Strip';

export default function App() {
  useParallaxLayers();
  useReveal();

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Strip />
        <Features />
        <Problem />
        <HowItWorks />
        <Platform />
        <Benefits />
        <OpenSakay />
        <Status />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
