import { Sandpack } from "@sandpack/react";
import { githubLight, sandpackDark } from "@sandpack/themes";

const Home: React.FC = () => {
  return (
    <div>
      <Sandpack />
      <Sandpack theme="dark" />
      <Sandpack theme={githubLight} template="nextjs" />
      <Sandpack options={{ readOnly: true }} theme={sandpackDark} />
    </div>
  );
};

export default Home;
