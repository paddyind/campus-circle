import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Start every new page at the top; the router otherwise keeps the previous page's scroll position. */
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

export default ScrollToTop;
